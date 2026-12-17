type WorkletPayload = Float32Array | ArrayBuffer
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
  process?: (inputs: Float32Array[], outputs: Float32Array[], params: WorkletParams) => boolean
}
interface WorkletPort {
  onmessage: ((event: { data: WorkletPayload }) => void) | null
  postMessage: (data: WorkletPayload) => void
}

interface ProcessorRegistration {
  ctor: new (options?: WorkletNodeOptions) => WorkletProcessorLike
  sampleRate: number
}

const registrations = new Map<string, ProcessorRegistration>()

function makePortPair(): [WorkletPort, WorkletPort] {
  const processorSide: WorkletPort = { onmessage: null, postMessage: () => {} }
  const nodeSide: WorkletPort = { onmessage: null, postMessage: () => {} }
  processorSide.postMessage = (data) => {
    setTimeout(() => nodeSide.onmessage?.({ data }), 0)
  }
  nodeSide.postMessage = (data) => {
    setTimeout(() => processorSide.onmessage?.({ data }), 0)
  }
  return [processorSide, nodeSide]
}

interface ShimmedAudioContext {
  sampleRate: number
  createScriptProcessor: (
    bufferSize: number,
    inputChannels: number,
    outputChannels: number,
  ) => ScriptProcessorNode
}

class PolyfilledWorkletNode {
  port: WorkletPort
  private processor: WorkletProcessorLike
  private node: ScriptProcessorNode

  constructor(ctx: ShimmedAudioContext, name: string, options?: WorkletNodeOptions) {
    const registration = registrations.get(name)
    if (!registration)
      throw new Error(`audio-worklet polyfill: processor ${name} is not registered`)
    const [processorPort, nodePort] = makePortPair()
    this.port = nodePort
    this.processor = new registration.ctor(options)
    this.processor.port = processorPort
    this.node = ctx.createScriptProcessor(4096, 1, options?.channelCount ?? 1)
    this.node.onaudioprocess = (event) => {
      const input = [event.inputBuffer.getChannelData(0)]
      const output = [event.outputBuffer.getChannelData(0)]
      const keep = this.processor.process?.(input, output, {}) ?? false
      if (!keep) output[0].set(input[0].subarray(0, output[0].length))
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
interface AudioContextCtorShim {
  prototype: object
  new (): ShimmedAudioContext
}

export function installAudioWorkletPolyfill(): void {
  // SAFETY: engines without the global provide no AudioContext at all; engines with
  // one but no audioWorklet are exactly the shim's target, and the probe below keeps
  // supported engines untouched.
  const Ctx = globalThis.AudioContext as AudioContextCtorShim | undefined
  if (!Ctx || Reflect.has(Ctx.prototype, 'audioWorklet')) return

  Object.defineProperty(Ctx.prototype, 'audioWorklet', {
    configurable: true,
    get(this: ShimmedAudioContext) {
      return shimAudioWorklet(this)
    },
  })
  Reflect.set(globalThis, 'AudioWorkletNode', PolyfilledWorkletNode)
}
