type WorkletPayload = Float32Array | ArrayBuffer
// SAFETY: sdk worklet sources exchange structured protocol objects ({event, data})
// over the same port that native code uses for transferable payloads, so the shim
// names the union instead of pretending the port only carries buffers.
type WorkletMessage = { event: number; data?: unknown } | WorkletPayload | string
type WorkletParams = Record<string, Float32Array>
type WorkletNodeOptions = {
  channelCount?: number
  processorOptions?: {
    wasmData: ArrayBuffer
    workerName?: string
    playerType?: number
  }
}

interface WorkletProcessorLike {
  port: WorkletPort
  process?: (inputs: Float32Array[][], outputs: Float32Array[][], params: WorkletParams) => boolean
}
type WorkletMessageListener = (event: { data: WorkletMessage }) => void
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

const registrations = new Map<string, ProcessorRegistration>()

function makePortPair(): [WorkletPort, WorkletPort] {
  const listeners: Array<{ side: 'processor' | 'node'; listener: WorkletMessageListener }> = []
  const sides = new Map<'processor' | 'node', WorkletPort>()
  const deliver = (side: 'processor' | 'node', data: WorkletMessage): void => {
    setTimeout(() => {
      // SAFETY: sdk worklets attach their receiver with port.onmessage while the
      // sdk host code registers with addEventListener; a shim delivering only one
      // of the two starves half the worklet protocol (this was the device dead end).
      sides.get(side)?.onmessage?.({ data })
      for (const entry of listeners) {
        if (entry.side === side) entry.listener({ data })
      }
    }, 0)
  }
  const makeSide = (side: 'processor' | 'node'): WorkletPort => {
    const port: WorkletPort = {
      onmessage: null,
      postMessage: (data) => deliver(side === 'processor' ? 'node' : 'processor', data),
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
  createScriptProcessor: (
    bufferSize: number,
    inputChannels: number,
    outputChannels: number,
  ) => ShimScriptProcessor
}

export class PolyfilledWorkletNode {
  port: WorkletPort
  private processor: WorkletProcessorLike
  private node: ShimScriptProcessor

  constructor(ctx: ShimmedAudioContext, name: string, options?: WorkletNodeOptions) {
    const registration = registrations.get(name)
    if (!registration)
      throw new Error(`audio-worklet polyfill: processor ${name} is not registered`)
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
    this.node.onaudioprocess = (event) => {
      // SAFETY: Web Audio hands process() arrays of channel arrays (outputs[0][0]
      // is the first channel of output zero), the sdk worklets index exactly that
      // shape, and the sdk player requests channelCount 2 whose second channel
      // only stays audible when the shim mirrors the first channel it filled.
      const input = [[event.inputBuffer.getChannelData(0)]]
      const output = [[event.outputBuffer.getChannelData(0)]]
      const keep = this.processor.process?.(input, output, {}) ?? false
      if (!keep) output[0][0].set(input[0][0].subarray(0, output[0][0].length))
      for (let channel = 1; channel < event.outputBuffer.numberOfChannels; channel += 1) {
        event.outputBuffer.getChannelData(channel).set(output[0][0])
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
function addModuleSource(ctx: ShimmedAudioContext, source: string): void {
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
  new Function(
    'AudioWorkletProcessor',
    'registerProcessor',
    'sampleRate',
    'currentFrame',
    'currentTime',
    source,
  )(AudioWorkletProcessor, registerProcessor, ctx.sampleRate, 0, 0)
}

function shimAudioWorklet(ctx: ShimmedAudioContext): ShimmedAudioWorklet {
  return {
    addModule: async (url: string) => {
      const response = await fetch(url)
      addModuleSource(ctx, await response.text())
      return true
    },
  }
}

interface ShimmedAudioWorklet {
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
