type WorkletPayload = Float32Array | Uint8Array | Int16Array | ArrayBuffer
// SAFETY: sdk worklet sources exchange structured protocol objects ({event, data})
// over the same port that native code uses for transferable payloads, so the shim
// names the union instead of pretending the port only carries buffers.
// SAFETY: worklet payloads are open trees ({event, data, playerType, ...}), so
// the body carries a schema-typed index signature whose leaves re-enter the tree.
type WorkletTreeValue = WorkletMessage | number | number[] | boolean | null | undefined
interface WorkletMessageBody {
  event?: number
  data?: WorkletTreeValue
  [key: string]: WorkletTreeValue
}
type WorkletMessage = WorkletMessageBody | WorkletPayload | string | WorkletMessage[]

// SAFETY: real ports structured-clone every message at post time, and the sdk's
// recorder frames are views into its shared opus heap (every frame rewrites the
// same malloc region); without the clone every delivered frame aliases the last
// one's bytes.
function clonePayload(value: WorkletMessage): WorkletMessage {
  if (value instanceof ArrayBuffer) return value.slice(0)
  if (value instanceof Uint8Array) return new Uint8Array(value)
  if (value instanceof Int16Array) return new Int16Array(value)
  if (value instanceof Float32Array) return new Float32Array(value)
  if (ArrayBuffer.isView(value)) {
    // SAFETY: any other typed-array view copies its viewed range through its own
    // constructor, which is the same thing the concrete branches above do.
    const ctor = value.constructor as new (view: WorkletMessage) => WorkletMessage
    return new ctor(value)
  }
  if (Array.isArray(value)) return value.map(clonePayload)
  if (value instanceof Object) {
    // SAFETY: only the body shape reaches this branch; entries hands back the
    // same tree the body carried, and the copy re-walks it as WorkletMessage.
    const entries = Object.entries(value as WorkletMessageBody)
    const copy: WorkletMessageBody = {}
    for (const [key, entry] of entries) {
      // SAFETY: each leaf re-enters the payload union the tree was built from.
      copy[key] = clonePayload(entry as WorkletMessage)
    }
    return copy
  }
  return value
}
type WorkletParams = Record<string, Float32Array>
type WorkletNodeOptions = {
  channelCount?: number
  processorOptions?: {
    wasmData?: ArrayBuffer
    workerName?: string
    playerType?: number
    transportWithList?: boolean
    [key: string]: WorkletTreeValue
  }
}

interface WorkletProcessorLike {
  port: WorkletPort
  process?: (inputs: Float32Array[][], outputs: Float32Array[][], params: WorkletParams) => boolean
}
// SAFETY: the shim port surface must also accept real MessagePort handlers whose
// event carries MessageEvent extras around the same {data} payload.
type WorkletMessageListener = (
  event: { data: WorkletMessage } & Partial<MessageEvent<WorkletMessage>>,
) => void
interface WorkletPort {
  onmessage: WorkletMessageListener | null
  postMessage: (data: WorkletMessage) => void
  start: () => void
  close: () => void
  addEventListener: (type: 'message', listener: WorkletMessageListener) => void
  removeEventListener: (type: 'message', listener: WorkletMessageListener) => void
}

interface ProcessorRegistration {
  ctor: new (options?: WorkletNodeOptions) => WorkletProcessorLike
  sampleRate: number
}

// SAFETY: registration is scoped per context so a module added to context A
// never satisfies node construction on context B (WPT construction-before-module).
const registrationsPerContext = new WeakMap<
  ShimmedAudioContext,
  Map<string, ProcessorRegistration>
>()

function registrationsFor(ctx: ShimmedAudioContext): Map<string, ProcessorRegistration> {
  let map = registrationsPerContext.get(ctx)
  if (!map) {
    map = new Map()
    registrationsPerContext.set(ctx, map)
  }
  return map
}

function makePortPair(): [WorkletPort, WorkletPort] {
  const listeners: Array<{ side: 'processor' | 'node'; listener: WorkletMessageListener }> = []
  const sides = new Map<'processor' | 'node', WorkletPort>()
  const deliver = (side: 'processor' | 'node', data: WorkletMessage): void => {
    setTimeout(() => {
      // SAFETY: sdk worklets attach their receiver with port.onmessage while the
      // sdk host code registers with addEventListener; a shim delivering only one
      // of the two starves half the worklet protocol (this was the device dead end).
      // A throwing receiver must not starve the rest (WPT throw-onmessage).
      try {
        sides.get(side)?.onmessage?.({ data })
      } catch {}
      for (const entry of listeners) {
        try {
          if (entry.side === side) entry.listener({ data })
        } catch {}
      }
    }, 0)
  }
  const makeSide = (side: 'processor' | 'node'): WorkletPort => {
    const port: WorkletPort = {
      onmessage: null,
      postMessage: (data) =>
        deliver(side === 'processor' ? 'node' : 'processor', clonePayload(data)),
      start: () => {},
      close: () => {
        for (let index = listeners.length - 1; index >= 0; index -= 1) {
          if (listeners[index].side === side) listeners.splice(index, 1)
        }
      },
      addEventListener: (_type, listener) => listeners.push({ side, listener }),
      removeEventListener: (_type, listener) => {
        const index = listeners.findIndex(
          (entry) => entry.side === side && entry.listener === listener,
        )
        if (index >= 0) listeners.splice(index, 1)
      },
    }
    sides.set(side, port)
    return port
  }
  return [makeSide('processor'), makeSide('node')]
}

type WorkletConnectTarget = PolyfilledWorkletNode | AudioNode
type ShimSourceNode = {
  connect: (destination: WorkletConnectTarget) => void
  disconnect: () => void
}

type ShimScriptProcessor = {
  onaudioprocess: ((event: AudioProcessingEvent) => void) | null
  connect: (destination: AudioNode) => void
  disconnect: () => void
}
export interface ShimmedAudioContext {
  sampleRate: number
  destination?: AudioNode
  createScriptProcessor: (
    bufferSize: number,
    inputChannels: number,
    outputChannels: number,
  ) => ShimScriptProcessor
}

export class PolyfilledWorkletNode {
  port: WorkletPort
  numberOfInputs: number
  numberOfOutputs: number
  channelCount: number
  channelCountMode: string
  channelInterpretation: string
  private processor: WorkletProcessorLike
  private node: ShimScriptProcessor
  private released = false

  constructor(ctx: ShimmedAudioContext, name: string, options?: WorkletNodeOptions) {
    const registration = registrationsFor(ctx).get(name)
    if (!registration)
      throw new DOMException(
        `audio-worklet polyfill: processor ${name} is not registered`,
        'InvalidStateError',
      )
    this.numberOfInputs = 1
    this.numberOfOutputs = 1
    this.channelCount = options?.channelCount ?? 1
    this.channelCountMode = 'explicit'
    this.channelInterpretation = 'speakers'
    const [processorPort, nodePort] = makePortPair()
    this.port = nodePort
    this.processor = new registration.ctor(options)
    // SAFETY: the base-class constructor hands each processor a detached port and
    // the sdk worklets attach their receiver there; rehoming that receiver onto
    // the shared pair is what routes node-side postMessages to the processor.
    const basePort = this.processor.port
    this.processor.port = processorPort
    if (basePort.onmessage) processorPort.onmessage = basePort.onmessage
    this.node = ctx.createScriptProcessor(4096, 1, options?.channelCount ?? 1)
    if (ctx.destination) this.node.connect(ctx.destination)
    this.node.onaudioprocess = (event) => {
      // SAFETY: Web Audio hands process() arrays of channel arrays covering every
      // output channel (outputs[0].length === channelCount; outputs[0][0] is the
      // first channel's Float32Array), and the sdk player pulls its PCM through
      // outputs[0].forEach so every channel must be handed over, not mirrored.
      const output = Array.from(
        { length: event.outputBuffer.numberOfChannels },
        (_channel, index) => event.outputBuffer.getChannelData(index),
      )
      if (this.released) return
      const input = [[event.inputBuffer.getChannelData(0)]]
      const keep = this.processor.process?.(input, [output], {}) ?? false
      if (!keep) {
        this.released = true
        for (const channel of output) channel.fill(0)
      }
    }
  }

  connect(destination: AudioNode): void {
    this.node.connect(destination)
  }

  disconnect(): void {
    this.node.disconnect()
  }
}

// SAFETY: the module sources are the sdk's own worklet bundles served from the app
// origin, so evaluating them with the shimmed globals matches the native pipeline.
function addModuleSource(ctx: ShimmedAudioContext, source: string, globalPort: MessagePort): void {
  const registrations = registrationsFor(ctx)
  const AudioWorkletProcessor = class {
    port: WorkletPort
    sampleRate: number
    options: WorkletNodeOptions | undefined
    constructor(options?: WorkletNodeOptions) {
      const [processorPort] = makePortPair()
      this.port = processorPort
      this.sampleRate = ctx.sampleRate
      this.options = options
    }
  }
  const registerProcessor = (
    name: string,
    ctor: new (options?: WorkletNodeOptions) => WorkletProcessorLike,
  ): void => {
    registrations.set(name, { ctor, sampleRate: ctx.sampleRate })
  }
  // SAFETY: the page global has no registerProcessor outside this eval window.
  const pageGlobal = globalThis as { registerProcessor?: unknown }
  pageGlobal.registerProcessor = registerProcessor
  try {
    new Function(
      'AudioWorkletProcessor',
      'registerProcessor',
      'sampleRate',
      'currentFrame',
      'currentTime',
      'port',
      source,
    )(AudioWorkletProcessor, registerProcessor, ctx.sampleRate, 0, 0, globalPort)
  } finally {
    delete pageGlobal.registerProcessor
  }
}

function shimAudioWorklet(ctx: ShimmedAudioContext): ShimmedAudioWorklet {
  const cached = shimPerContext.get(ctx)
  if (cached) return cached
  const channel = new MessageChannel()
  const globalPort = channel.port2
  globalPort.start()
  const shim: ShimmedAudioWorklet = {
    port: channel.port1,
    addModule: async (url: string) => {
      const response = await fetch(url)
      addModuleSource(ctx, await response.text(), globalPort)
      return true
    },
  }
  shimPerContext.set(ctx, shim)
  return shim
}

const shimPerContext = new WeakMap<ShimmedAudioContext, ShimmedAudioWorklet>()

interface ShimmedAudioWorklet {
  port: MessagePort
  addModule: (url: string) => Promise<boolean>
}

function bypassConnectOn(node: ShimSourceNode): ShimSourceNode {
  const connect = node.connect.bind(node)
  // SAFETY: sdk source nodes connect straight into the worklet node before the
  // node reaches the destination and Blink rejects a plain-object target with
  // TypeError, which left the ScriptProcessor out of the render graph; shim nodes
  // render without any input, so edges aimed at them are dropped here.
  node.connect = (destination) => {
    if (destination instanceof PolyfilledWorkletNode) return node
    return connect(destination)
  }
  return node
}

interface AudioContextCtorShim {
  prototype: {
    audioWorklet?: unknown
    createBufferSource?: () => ShimSourceNode
    createMediaStreamSource?: (stream: MediaStream) => ShimSourceNode
  }
  new (): ShimmedAudioContext
}

export function installAudioWorkletPolyfill(): void {
  // SAFETY: engines without the global provide no AudioContext at all; engines with
  // one but no audioWorklet are exactly the shim's target, and the probe below keeps
  // supported engines untouched.
  const Ctx = globalThis.AudioContext as AudioContextCtorShim | undefined
  if (!Ctx || Reflect.has(Ctx.prototype, 'audioWorklet')) return

  const proto = Ctx.prototype
  Object.defineProperty(proto, 'audioWorklet', {
    configurable: true,
    get(this: ShimmedAudioContext) {
      return shimAudioWorklet(this)
    },
  })
  Reflect.set(globalThis, 'AudioWorkletNode', PolyfilledWorkletNode)
  const originalBufferSource = proto.createBufferSource
  if (originalBufferSource) {
    Object.defineProperty(proto, 'createBufferSource', {
      configurable: true,
      value(this: ShimmedAudioContext) {
        return bypassConnectOn(originalBufferSource.call(this))
      },
    })
  }
  const originalStreamSource = proto.createMediaStreamSource
  if (originalStreamSource) {
    Object.defineProperty(proto, 'createMediaStreamSource', {
      configurable: true,
      value(this: ShimmedAudioContext, stream: MediaStream) {
        return bypassConnectOn(originalStreamSource.call(this, stream))
      },
    })
  }
}
