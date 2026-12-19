// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { installAudioWorkletPolyfill, PolyfilledWorkletNode } from '@vois/polyfill'

const WL_WORKLET_NODE = {
  OPEN_REQ: 0,
  OPEN_RSP: 1,
  CLOSE_REQ: 2,
  CLOSE_RSP: 3,
  START_REQ: 4,
  START_RSP: 5,
  STOP_REQ: 6,
  STOP_RSP: 7,
  DATA_IND: 8,
  PUT_DATA: 12,
  END_DATA: 13,
  FINISH_PLAY: 15,
  POS_REQ: 16,
  POS_RSP: 17,
} as const

function findSdkRoot(): string | null {
  let dir = process.cwd()
  for (let depth = 0; depth < 12; depth += 1) {
    const candidate = resolve(dir, 'node_modules/@vois/weila-sdk-core')
    if (existsSync(resolve(candidate, 'dist/worklets/weila_player.worklet.iife.js')))
      return candidate
    const parent = resolve(dir, '..')
    if (parent === dir) return null
    dir = parent
  }
  return null
}

function findAppRoot(): string | null {
  let dir = process.cwd()
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(resolve(dir, 'public/opuslibs.wasm'))) return dir
    const parent = resolve(dir, '..')
    if (parent === dir) return null
    dir = parent
  }
  return null
}

const sdkRoot = findSdkRoot()
const appRoot = findAppRoot()
const WORKLET_DIR = sdkRoot ? resolve(sdkRoot, 'dist/worklets') : ''
const OPUS_WASM = appRoot ? resolve(appRoot, 'public/opuslibs.wasm') : ''
const sdkAssetsReady = Boolean(sdkRoot && appRoot)

const playerWorkletSource = sdkRoot
  ? readFileSync(`${WORKLET_DIR}/weila_player.worklet.iife.js`, 'utf8')
  : ''
const recorderWorkletSource = sdkRoot
  ? readFileSync(`${WORKLET_DIR}/weila_recorder.worklet.iife.js`, 'utf8')
  : ''
const opusWasmBytes = sdkAssetsReady ? readFileSync(OPUS_WASM) : new Uint8Array(0)
const opusWasmBuffer = new ArrayBuffer(opusWasmBytes.byteLength)
new Uint8Array(opusWasmBuffer).set(opusWasmBytes)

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
  connect: (destination: AudioNode | null) => void
  disconnect: () => void
  bufferSize: number
  inputChannels: number
  outputChannels: number
}

function makeContextStub() {
  const scriptProcessors: FakeScriptProcessor[] = []
  class AudioContextStub {
    sampleRate = 16000
    scriptProcessors = scriptProcessors
    // SAFETY: the install attaches the audioWorklet shim onto the prototype; the
    // declare field types that surface without emitting an own property that
    // would shadow the install's getter.
    declare audioWorklet?: { addModule: (url: string) => Promise<boolean> }

    createScriptProcessor(bufferSize: number, inputChannels: number, outputChannels: number) {
      const node: FakeScriptProcessor = {
        bufferSize,
        inputChannels,
        outputChannels,
        onaudioprocess: null,
        connect: () => {},
        disconnect: () => {},
      }
      scriptProcessors.push(node)
      return node
    }

    createBufferSource() {
      return { connect: () => {}, disconnect: () => {}, start: () => {}, stop: () => {} }
    }

    createMediaStreamSource(_stream: MediaStream | null) {
      return { connect: () => {}, disconnect: () => {} }
    }
  }
  return { AudioContextStub, scriptProcessors }
}

function makeProcessEvent(
  inputSamples: Float32Array | null,
  frames: number,
  channels: number,
): WorkletProcessEvent {
  const makeBuffer = (fillFrom: Float32Array | null): WorkletChannelBuffer => {
    const channelData = Array.from({ length: channels }, () => {
      const data = new Float32Array(frames)
      if (fillFrom) data.set(fillFrom.subarray(0, Math.min(fillFrom.length, frames)))
      return data
    })
    return {
      getChannelData: (index: number) => channelData[index] ?? new Float32Array(frames),
      numberOfChannels: channels,
    }
  }
  return { inputBuffer: makeBuffer(inputSamples), outputBuffer: makeBuffer(null) }
}

const flushDelivery = async (rounds = 3) => {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
}

type WorkletEvent = { event: number; data?: unknown }

function collectEvents(node: PolyfilledWorkletNode): WorkletEvent[] {
  const events: WorkletEvent[] = []
  node.port.addEventListener('message', (event) => {
    // SAFETY: every protocol message is the {event, data} body the tests assert on.
    events.push(event.data as WorkletEvent)
  })
  return events
}

function eventsFrom(events: WorkletEvent[], eventId: number, fromIndex: number): number {
  for (let index = fromIndex; index < events.length; index += 1) {
    if (events[index].event === eventId) return index
  }
  return -1
}

async function waitFor(
  events: WorkletEvent[],
  eventId: number,
  fromIndex = 0,
  timeoutMs = 10000,
): Promise<{ index: number; event: WorkletEvent }> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const index = eventsFrom(events, eventId, fromIndex)
    if (index >= 0) return { index, event: events[index] }
    if (Date.now() > deadline) throw new Error(`worklet event ${eventId} never arrived`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

function stubWorkletFetch(): void {
  const fetchMock = vi.fn(async (url: string) => {
    const source = String(url).endsWith('recorder.worklet.js')
      ? recorderWorkletSource
      : playerWorkletSource
    return { ok: true, text: async () => source }
  })
  vi.stubGlobal('fetch', fetchMock)
}

function stubFetchWith(source: string): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, text: async () => source })),
  )
}

const ECHO_SOURCE = `
class EchoProcessor extends AudioWorkletProcessor {
  constructor(options) { super(options); this.port.onmessage = (event) => this.port.postMessage(event.data) }
  process() { return true }
}
registerProcessor('echo_processor', EchoProcessor)
`

// SAFETY: the render handler the shim registers is always present after node
// construction; the throw keeps TS honest about the null possibility.
function requireRender(sp: FakeScriptProcessor): (event: WorkletProcessEvent) => void {
  const handler = sp.onaudioprocess
  if (!handler) throw new Error('shim did not register an audio-process handler')
  return handler
}

describe('audio-worklet polyfill compat', () => {
  beforeEach(() => {
    Reflect.deleteProperty(globalThis, 'AudioContext')
    Reflect.deleteProperty(globalThis, 'AudioWorkletNode')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(globalThis, 'AudioContext')
    Reflect.deleteProperty(globalThis, 'AudioWorkletNode')
  })

  describe('port semantics (real MessagePort contract)', () => {
    it('delivers a structured copy: sender-side mutation never reaches the receiver', async () => {
      const { AudioContextStub } = makeContextStub()
      Reflect.set(globalThis, 'AudioContext', AudioContextStub)
      installAudioWorkletPolyfill()
      const ctx = new AudioContextStub()
      stubFetchWith(ECHO_SOURCE)
      const worklet = ctx.audioWorklet
      if (!worklet) throw new Error('install did not attach the audioWorklet shim')
      await worklet.addModule('/worklets/echo.worklet.js')
      const node = new PolyfilledWorkletNode(ctx, 'echo_processor')
      const received: unknown[] = []
      node.port.addEventListener('message', (event) => {
        received.push(event.data)
      })
      const heap = new ArrayBuffer(8)
      const frameA = new Uint8Array(heap, 0, 4)
      frameA.set([1, 2, 3, 4])
      node.port.postMessage({ event: 8, data: { type: 'buffer', data: frameA } })
      frameA.set([9, 9, 9, 9])
      node.port.postMessage({ event: 8, data: { type: 'buffer', data: frameA } })
      await flushDelivery()
      expect(received).toHaveLength(2)
      // SAFETY: the recorder-shaped message carries {type:'buffer', data: view}.
      const frameOf = (index: number) =>
        (received[index] as { data: { data: Uint8Array } }).data.data
      const first = frameOf(0)
      const second = frameOf(1)
      expect([...first]).toEqual([1, 2, 3, 4])
      expect([...second]).toEqual([9, 9, 9, 9])
      expect(first.buffer).not.toBe(heap)
      expect(second.buffer).not.toBe(first.buffer)
    })

    it('clones array buffers handed across the port (sdk player put-data shape)', async () => {
      const { AudioContextStub } = makeContextStub()
      Reflect.set(globalThis, 'AudioContext', AudioContextStub)
      installAudioWorkletPolyfill()
      const ctx = new AudioContextStub()
      stubFetchWith(ECHO_SOURCE)
      const worklet = ctx.audioWorklet
      if (!worklet) throw new Error('install did not attach the audioWorklet shim')
      await worklet.addModule('/worklets/echo.worklet.js')
      const node = new PolyfilledWorkletNode(ctx, 'echo_processor')
      const received: unknown[] = []
      node.port.addEventListener('message', (event) => {
        received.push(event.data)
      })
      const payload = new ArrayBuffer(4)
      new Uint8Array(payload).set([7, 7, 7, 7])
      node.port.postMessage({
        event: WL_WORKLET_NODE.PUT_DATA,
        data: { buffer: payload, lengthList: [4] },
      })
      await flushDelivery()
      // SAFETY: the echo processor posts the {event, data} body back verbatim.
      const echoed = (received[0] as WorkletEvent).data as { buffer: ArrayBuffer }
      expect([...new Uint8Array(echoed.buffer)]).toEqual([7, 7, 7, 7])
      expect(echoed.buffer).not.toBe(payload)
    })

    it('keeps per-direction fifo order across many messages', async () => {
      const { AudioContextStub } = makeContextStub()
      Reflect.set(globalThis, 'AudioContext', AudioContextStub)
      installAudioWorkletPolyfill()
      const ctx = new AudioContextStub()
      stubFetchWith(ECHO_SOURCE)
      const worklet = ctx.audioWorklet
      if (!worklet) throw new Error('install did not attach the audioWorklet shim')
      await worklet.addModule('/worklets/echo.worklet.js')
      const node = new PolyfilledWorkletNode(ctx, 'echo_processor')
      const received: number[] = []
      node.port.addEventListener('message', (event) => {
        // SAFETY: the echo processor posts the {seq} body back verbatim.
        received.push((event.data as { seq: number }).seq)
      })
      for (let seq = 0; seq < 10; seq += 1) node.port.postMessage({ seq })
      await flushDelivery(12)
      expect(received).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    })

    it('stops delivering to a side after port.close', async () => {
      const { AudioContextStub } = makeContextStub()
      Reflect.set(globalThis, 'AudioContext', AudioContextStub)
      installAudioWorkletPolyfill()
      const ctx = new AudioContextStub()
      stubFetchWith(ECHO_SOURCE)
      const worklet = ctx.audioWorklet
      if (!worklet) throw new Error('install did not attach the audioWorklet shim')
      await worklet.addModule('/worklets/echo.worklet.js')
      const node = new PolyfilledWorkletNode(ctx, 'echo_processor')
      const received: unknown[] = []
      node.port.addEventListener('message', (event) => {
        received.push(event.data)
      })
      node.port.postMessage({ seq: 1 })
      await flushDelivery(2)
      expect(received).toHaveLength(1)
      node.port.close()
      node.port.postMessage({ seq: 2 })
      await flushDelivery(2)
      expect(received).toHaveLength(1)
    })
  })

  describe('process() contract (web audio shape)', () => {
    it('hands process() channel-array shaped outputs sized to channelCount', async () => {
      const { AudioContextStub } = makeContextStub()
      Reflect.set(globalThis, 'AudioContext', AudioContextStub)
      installAudioWorkletPolyfill()
      const ctx = new AudioContextStub()
      const source = `
class ShapeProbe extends AudioWorkletProcessor {
  constructor(options) {
    super(options)
    this.port.onmessage = () => {}
    this.reported = false
    this.carriedOptions = options
  }
  process(inputs, outputs) {
    if (!this.reported) {
      this.reported = true
      this.port.postMessage({
        outputCount: outputs.length,
        channelCount: outputs[0].length,
        frameCount: outputs[0][0].length,
        isFloat32: outputs[0][0] instanceof Float32Array,
        inputChannels: inputs[0].length,
        sampleRate: this.sampleRate,
        currentFrame: currentFrame,
        currentTime: currentTime,
        carriedOptions: this.carriedOptions,
      })
    }
    return true
  }
}
registerProcessor('shape_probe', ShapeProbe)
`
      stubFetchWith(source)
      const worklet = ctx.audioWorklet
      if (!worklet) throw new Error('install did not attach the audioWorklet shim')
      await worklet.addModule('/worklets/shape.worklet.js')
      const node = new PolyfilledWorkletNode(ctx, 'shape_probe', {
        channelCount: 2,
        processorOptions: { marker: 'sdk-player' },
      })
      const events = collectEvents(node)
      const sp = ctx.scriptProcessors[ctx.scriptProcessors.length - 1]
      const render = requireRender(sp)
      render(makeProcessEvent(null, 4096, 2))
      await flushDelivery(2)
      expect(events).toHaveLength(1)
      expect(events[0]).toMatchObject({
        outputCount: 1,
        channelCount: 2,
        frameCount: 4096,
        isFloat32: true,
        inputChannels: 1,
        sampleRate: 16000,
        currentFrame: 0,
        currentTime: 0,
        carriedOptions: { channelCount: 2, processorOptions: { marker: 'sdk-player' } },
      })
    })
  })

  describe('sdk worklet round trip (real bundles, real opus wasm)', () => {
    it.skipIf(!sdkAssetsReady)(
      'carries recorder open/start/encode/stop/close through the shim',
      async () => {
        const { AudioContextStub } = makeContextStub()
        Reflect.set(globalThis, 'AudioContext', AudioContextStub)
        installAudioWorkletPolyfill()
        stubWorkletFetch()
        const ctx = new AudioContextStub()
        const worklet = ctx.audioWorklet
        if (!worklet) throw new Error('install did not attach the audioWorklet shim')
        await worklet.addModule('/worklets/weila_recorder.worklet.js')
        const node = new PolyfilledWorkletNode(ctx, 'weila_recorder_processor', {
          processorOptions: { wasmData: opusWasmBuffer, transportWithList: false },
        })
        const events = collectEvents(node)
        const sp = ctx.scriptProcessors[ctx.scriptProcessors.length - 1]
        const render = requireRender(sp)

        node.port.postMessage({
          event: WL_WORKLET_NODE.OPEN_REQ,
          data: { sampleRate: 16000, bitRate: 20000 },
        })
        const openRsp = await waitFor(events, WL_WORKLET_NODE.OPEN_RSP)
        expect(openRsp.event.data).toMatchObject({ result: true })

        node.port.postMessage({ event: WL_WORKLET_NODE.START_REQ })
        const samplesPerCall = 4096
        for (let call = 0; call < 60; call += 1) {
          const input = new Float32Array(samplesPerCall)
          for (let i = 0; i < samplesPerCall; i += 1) {
            input[i] = 0.4 * Math.sin((2 * Math.PI * 440 * (call * samplesPerCall + i)) / 16000)
          }
          render(makeProcessEvent(input, samplesPerCall, 1))
          await flushDelivery(2)
        }
        const startRsp = await waitFor(events, WL_WORKLET_NODE.START_RSP)
        expect(startRsp.event.data).toMatchObject({ result: true })

        // SAFETY: every DATA_IND carries {type:'buffer', data: encodedFrame}.
        const dataFrames = events
          .filter((entry) => entry.event === WL_WORKLET_NODE.DATA_IND)
          .map((entry) => entry.data as { data: Uint8Array })
          .map((entry) => entry.data)
        expect(dataFrames.length).toBeGreaterThanOrEqual(50)
        expect(dataFrames.every((frame) => frame.length > 0)).toBe(true)
        expect(new Set(dataFrames.map((frame) => [...frame].join(','))).size).toBeGreaterThan(2)
        expect([...dataFrames[0]].join(',')).not.toBe(
          [...dataFrames[dataFrames.length - 1]].join(','),
        )

        node.port.postMessage({ event: WL_WORKLET_NODE.STOP_REQ })
        await flushDelivery(1)
        render(makeProcessEvent(null, samplesPerCall, 1))
        await flushDelivery(2)
        const stopRsp = await waitFor(events, WL_WORKLET_NODE.STOP_RSP)
        expect(stopRsp.event.data).toMatchObject({ result: true })
        node.port.postMessage({ event: WL_WORKLET_NODE.CLOSE_REQ })
        const closeRsp = await waitFor(events, WL_WORKLET_NODE.CLOSE_RSP)
        expect(closeRsp.event.data).toMatchObject({ result: true })
      },
      30000,
    )

    it.skipIf(!sdkAssetsReady)(
      'plays recorder-encoded opus back through the player worklet to FINISH_PLAY',
      async () => {
        const { AudioContextStub } = makeContextStub()
        Reflect.set(globalThis, 'AudioContext', AudioContextStub)
        installAudioWorkletPolyfill()
        stubWorkletFetch()
        const ctx = new AudioContextStub()
        const worklet = ctx.audioWorklet
        if (!worklet) throw new Error('install did not attach the audioWorklet shim')
        await worklet.addModule('/worklets/weila_recorder.worklet.js')
        await worklet.addModule('/worklets/weila_player.worklet.js')
        const samplesPerCall = 4096

        const recorder = new PolyfilledWorkletNode(ctx, 'weila_recorder_processor', {
          processorOptions: { wasmData: opusWasmBuffer, transportWithList: false },
        })
        const recorderEvents = collectEvents(recorder)
        const recorderRender = requireRender(ctx.scriptProcessors[ctx.scriptProcessors.length - 1])
        recorder.port.postMessage({
          event: WL_WORKLET_NODE.OPEN_REQ,
          data: { sampleRate: 16000, bitRate: 20000 },
        })
        await waitFor(recorderEvents, WL_WORKLET_NODE.OPEN_RSP)
        recorder.port.postMessage({ event: WL_WORKLET_NODE.START_REQ })
        for (let call = 0; call < 60; call += 1) {
          const input = new Float32Array(samplesPerCall)
          for (let i = 0; i < samplesPerCall; i += 1) {
            input[i] = 0.4 * Math.sin((2 * Math.PI * 440 * (call * samplesPerCall + i)) / 16000)
          }
          recorderRender(makeProcessEvent(input, samplesPerCall, 1))
          await flushDelivery(2)
        }
        await waitFor(recorderEvents, WL_WORKLET_NODE.START_RSP)
        // SAFETY: every DATA_IND carries {type:'buffer', data: encodedFrame}.
        const frames = recorderEvents
          .filter((entry) => entry.event === WL_WORKLET_NODE.DATA_IND)
          .map((entry) => entry.data as { data: Uint8Array })
          .map((entry) => entry.data)
        expect(frames.length).toBeGreaterThanOrEqual(50)

        const player = new PolyfilledWorkletNode(ctx, 'weila_player_processor', {
          channelCount: 2,
          processorOptions: { wasmData: opusWasmBuffer, workerName: 'ptt', playerType: 1 },
        })
        const playerEvents = collectEvents(player)
        const playerRender = requireRender(ctx.scriptProcessors[ctx.scriptProcessors.length - 1])

        player.port.postMessage({ event: WL_WORKLET_NODE.OPEN_REQ, data: { sampleRate: 16000 } })
        const openRsp = await waitFor(playerEvents, WL_WORKLET_NODE.OPEN_RSP)
        expect(openRsp.event.data).toMatchObject({ result: true })

        player.port.postMessage({ event: WL_WORKLET_NODE.START_REQ })
        await flushDelivery(1)
        playerRender(makeProcessEvent(null, samplesPerCall, 2))
        await flushDelivery(2)
        const startRsp = await waitFor(playerEvents, WL_WORKLET_NODE.START_RSP)
        expect(startRsp.event.data).toMatchObject({ result: true })

        const total = frames.reduce((sum, frame) => sum + frame.length, 0)
        const composite = new Uint8Array(total)
        const lengthList: number[] = []
        let cursor = 0
        for (const frame of frames) {
          composite.set(frame, cursor)
          lengthList.push(frame.length)
          cursor += frame.length
        }
        player.port.postMessage({
          event: WL_WORKLET_NODE.PUT_DATA,
          data: { buffer: composite.buffer, lengthList },
        })
        await flushDelivery(4)

        player.port.postMessage({ event: WL_WORKLET_NODE.POS_REQ })
        const posBefore = await waitFor(playerEvents, WL_WORKLET_NODE.POS_RSP)
        // SAFETY: POS_RSP data always carries {frames}.
        expect((posBefore.event.data as { frames: number }).frames).toBe(0)

        for (let call = 0; call < 10; call += 1) {
          playerRender(makeProcessEvent(null, samplesPerCall, 2))
          await flushDelivery(2)
        }
        player.port.postMessage({ event: WL_WORKLET_NODE.POS_REQ })
        const posAfter = await waitFor(playerEvents, WL_WORKLET_NODE.POS_RSP, posBefore.index + 1)
        // SAFETY: POS_RSP data always carries {frames}.
        const playedFrames = (posAfter.event.data as { frames: number }).frames
        expect(playedFrames).toBeGreaterThan(0)
        expect(playedFrames).toBeLessThanOrEqual(24000)

        player.port.postMessage({ event: WL_WORKLET_NODE.END_DATA })
        const finishWait = await waitFor(
          playerEvents,
          WL_WORKLET_NODE.FINISH_PLAY,
          posAfter.index,
          5000,
        ).catch(() => null)
        if (!finishWait) {
          for (let call = 0; call < 10; call += 1) {
            playerRender(makeProcessEvent(null, samplesPerCall, 2))
            await flushDelivery(3)
          }
        }
        await waitFor(playerEvents, WL_WORKLET_NODE.FINISH_PLAY, posAfter.index)
      },
      45000,
    )
  })
})
