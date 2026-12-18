// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import type { ShimmedAudioContext } from './audio-worklet-polyfill'
import { installAudioWorkletPolyfill, PolyfilledWorkletNode } from './audio-worklet-polyfill'

type WorkletChannelBuffer = {
  getChannelData: (index: number) => Float32Array
  numberOfChannels: number
}
type WorkletProcessEvent = {
  inputBuffer: WorkletChannelBuffer
  outputBuffer: WorkletChannelBuffer
}
type FakeScriptProcessor = {
  onaudioprocess: ((event: WorkletProcessEvent) => void) | null
  connect: (destination: ConnectDestination) => void
  disconnect: () => void
}
type ConnectDestination = AudioNode | null | { port: unknown }
type NodeOptions = { channelCount?: number }
type ShimNode = PolyfilledWorkletNode
type ConnectLogEntry = {
  kind: 'buffer-source' | 'media-stream' | 'script-processor'
  destination: ConnectDestination
}
type ContextStubPrototype = {
  createBufferSource?: unknown
  createMediaStreamSource?: unknown
}

function makeContextStub() {
  const connectLog: ConnectLogEntry[] = []
  const scriptProcessors: FakeScriptProcessor[] = []
  class AudioContextStub {
    sampleRate = 16000
    declare audioWorklet?: { addModule: (url: string) => Promise<boolean> }
    connectLog = connectLog
    scriptProcessors = scriptProcessors

    createScriptProcessor(bufferSize: number, inputChannels: number, outputChannels: number) {
      const node: FakeScriptProcessor & {
        bufferSize: number
        inputChannels: number
        outputChannels: number
      } = {
        bufferSize,
        inputChannels,
        outputChannels,
        onaudioprocess: null,
        connect: (destination) => {
          connectLog.push({ kind: 'script-processor', destination })
        },
        disconnect: () => {},
      }
      scriptProcessors.push(node)
      return node
    }

    createBufferSource() {
      return {
        connect: (destination: ConnectDestination) => {
          connectLog.push({ kind: 'buffer-source', destination })
        },
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      }
    }

    createMediaStreamSource(_stream: MediaStream | null) {
      return {
        connect: (destination: ConnectDestination) => {
          connectLog.push({ kind: 'media-stream', destination })
        },
        disconnect: () => {},
      }
    }
  }
  return { AudioContextStub, connectLog, scriptProcessors }
}

const echoWorkletSource = `
class EchoProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super(options)
    this.port.onmessage = (event) => {
      if (event.data === '__start__') { this.started = true; return }
      this.port.postMessage({ got: event.data, sampleRate: this.sampleRate })
    }
  }
  process(inputs, outputs) {
    outputs[0].forEach((channel) => channel.fill(0.5))
    return true
  }
}
registerProcessor('echo_processor', EchoProcessor)
`

async function installWithSource(workletSource: string) {
  const fetchMock = vi.fn(async () => ({ ok: true, text: async () => workletSource }))
  vi.stubGlobal('fetch', fetchMock)
  const { AudioContextStub, connectLog, scriptProcessors } = makeContextStub()
  Reflect.set(globalThis, 'AudioContext', AudioContextStub)
  installAudioWorkletPolyfill()
  const ctx = new AudioContextStub()
  const worklet = ctx.audioWorklet
  if (!worklet) throw new Error('install did not attach the audioWorklet shim')
  await worklet.addModule('/worklets/under-test.worklet.js')
  return { ctx, AudioContextStub, connectLog, scriptProcessors, fetchMock }
}

function createNode(ctx: ShimmedAudioContext, options?: NodeOptions): ShimNode {
  return new PolyfilledWorkletNode(ctx, 'echo_processor', options)
}

function makeProcessEvent(channels: number, frames = 8): WorkletProcessEvent {
  const makeBuffer = (fill: number): WorkletChannelBuffer => {
    const channelData = Array.from({ length: channels }, () => new Float32Array(frames).fill(fill))
    return {
      getChannelData: (index: number) => channelData[index] ?? new Float32Array(frames),
      numberOfChannels: channels,
    }
  }
  return { inputBuffer: makeBuffer(0.25), outputBuffer: makeBuffer(0) }
}

const flushMessageHops = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('audio-worklet polyfill', () => {
  beforeEach(() => {
    Reflect.deleteProperty(globalThis, 'AudioContext')
    Reflect.deleteProperty(globalThis, 'AudioWorkletNode')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(globalThis, 'AudioContext')
    Reflect.deleteProperty(globalThis, 'AudioWorkletNode')
  })

  it('stays inert when the engine already exposes audioWorklet', () => {
    function supportedAudioContext() {}
    Object.defineProperty(supportedAudioContext.prototype, 'audioWorklet', { value: {} })
    Reflect.set(globalThis, 'AudioContext', supportedAudioContext)
    installAudioWorkletPolyfill()
    expect(globalThis).not.toHaveProperty('AudioWorkletNode')
    // SAFETY: reading the stub prototype back only checks the untouched factories.
    const proto = supportedAudioContext.prototype as ContextStubPrototype
    expect(proto.createBufferSource).toBeUndefined()
    expect(proto.createMediaStreamSource).toBeUndefined()
  })

  it('exposes audioWorklet and AudioWorkletNode after install', async () => {
    const { AudioContextStub } = await installWithSource(echoWorkletSource)
    expect(globalThis).toHaveProperty('AudioWorkletNode')
    expect('audioWorklet' in AudioContextStub.prototype).toBe(true)
  })

  it('delivers node postMessages to the processor onmessage receiver and back', async () => {
    const { ctx } = await installWithSource(echoWorkletSource)
    const node = createNode(ctx)
    const received: unknown[] = []
    node.port.addEventListener('message', (event) => {
      received.push(event.data)
    })
    node.port.postMessage({ event: 12, data: 'payload' })
    await flushMessageHops()
    expect(received).toEqual([{ got: { event: 12, data: 'payload' }, sampleRate: 16000 }])
  })

  it('keeps the processor receiver live across a second delivery', async () => {
    const { ctx } = await installWithSource(echoWorkletSource)
    const node = createNode(ctx)
    const received: unknown[] = []
    node.port.addEventListener('message', (event) => {
      received.push(event.data)
    })
    node.port.postMessage('__start__')
    node.port.postMessage({ event: 16 })
    await flushMessageHops()
    expect(received).toEqual([{ got: { event: 16 }, sampleRate: 16000 }])
  })

  it('drops source-node connects aimed at the shim while routing real connects', async () => {
    const { ctx, connectLog } = await installWithSource(echoWorkletSource)
    const node = createNode(ctx)
    connectLog.length = 0

    const source = ctx.createBufferSource()
    expect(() => source.connect(node)).not.toThrow()
    expect(connectLog).toEqual([])

    // SAFETY: the stub context records the destination reference only; no WebAudio
    // graph runs in jsdom, so a bare object stands in for the AudioNode.
    const destination = {} as AudioNode
    source.connect(destination)
    expect(connectLog).toEqual([{ kind: 'buffer-source', destination }])

    const micSource = ctx.createMediaStreamSource(null)
    expect(() => micSource.connect(node)).not.toThrow()
    expect(connectLog).toEqual([{ kind: 'buffer-source', destination }])
  })

  it('keeps the shim node connected to the destination and hands over every channel', async () => {
    const { ctx, connectLog, scriptProcessors } = await installWithSource(echoWorkletSource)
    const node = createNode(ctx, { channelCount: 2 })
    // SAFETY: the stub context records the destination reference only; no WebAudio
    // graph runs in jsdom, so a bare object stands in for the AudioNode.
    const destination = {} as AudioNode
    node.connect(destination)
    expect(connectLog).toEqual([{ kind: 'script-processor', destination }])

    const sp = scriptProcessors[scriptProcessors.length - 1]
    const render = sp.onaudioprocess
    if (!render) throw new Error('shim did not register an audio-process handler')

    const event = makeProcessEvent(2)
    render(event)
    const first = event.outputBuffer.getChannelData(0)
    const second = event.outputBuffer.getChannelData(1)
    expect(first[0]).toBe(0.5)
    expect(second[0]).toBe(0.5)
  })

  it('releases and silences a node whose processor declines to process', async () => {
    const muteSource = `
class MuteProcessor extends AudioWorkletProcessor {
  calls = 0
  process(inputs, outputs) {
    this.calls += 1
    this.port.postMessage({ calls: this.calls })
    outputs[0][0].fill(0.9)
    return false
  }
}
registerProcessor('mute_processor', MuteProcessor)
`
    const { ctx, scriptProcessors } = await installWithSource(muteSource)
    const node = new PolyfilledWorkletNode(ctx, 'mute_processor')
    const callCounts: number[] = []
    node.port.addEventListener('message', (event) => {
      // SAFETY: the mute processor reports {calls} on every invocation.
      callCounts.push((event.data as { calls: number }).calls)
    })

    const sp = scriptProcessors[scriptProcessors.length - 1]
    const render = sp.onaudioprocess
    if (!render) throw new Error('shim did not register an audio-process handler')
    const first = makeProcessEvent(1)
    render(first)
    const second = makeProcessEvent(1)
    render(second)
    await flushMessageHops()
    expect(first.outputBuffer.getChannelData(0)[0]).toBe(0)
    expect(second.outputBuffer.getChannelData(0)[0]).toBe(0)
    expect(callCounts).toEqual([1])
  })

  it('rejects unknown processor names', async () => {
    const { ctx } = await installWithSource(echoWorkletSource)
    expect(() => createNode(ctx)).not.toThrow()
    expect(() => new PolyfilledWorkletNode(ctx, 'missing_processor')).toThrow('not registered')
  })
})
