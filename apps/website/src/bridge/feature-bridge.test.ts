// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { computed } from 'vue'
import {
  APP_FEATURES,
  createFeatureSupport,
  featureOverrides,
  featureSupported,
  probeFeatureSupport,
  setFeatureOverride,
  setSimulatedFeatureOverrides,
  type FeatureBridge,
  type NativeFeatureAnswer,
  type NativeFeatureSource,
} from './feature-bridge'

const platform = vi.hoisted(() => ({
  android: false,
  ios: false,
  debugWebview: false,
  simulationEnabled: true,
}))

vi.mock('@vois/webview-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@vois/webview-bridge')>()
  return {
    ...actual,
    isAndroid: () => platform.android,
    isIOS: () => platform.ios,
  }
})

vi.mock('~/composables/useWebviewDebug', () => ({
  isWebviewDebug: () => platform.debugWebview,
  isFeatureSimulationEnabled: () => platform.simulationEnabled,
}))

function bridgeDouble(answer: () => Promise<NativeFeatureAnswer>) {
  const request = vi.fn(answer)
  const bridge: FeatureBridge = { request }
  return { bridge, request }
}

function source(
  whenReady: () => Promise<FeatureBridge | undefined>,
  supported = () => true,
): NativeFeatureSource {
  return { supported, whenReady }
}

function answerWith(features: Record<string, boolean>): NativeFeatureAnswer {
  return { errcode: 0, errmsg: '', data: { features } }
}

beforeEach(() => {
  platform.android = true
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  platform.android = false
  platform.ios = false
  platform.debugWebview = false
  platform.simulationEnabled = true
  setSimulatedFeatureOverrides({})
})

describe('createFeatureSupport', () => {
  it('reports each app feature from the App answer', async () => {
    const { bridge, request } = bridgeDouble(() =>
      Promise.resolve(answerWith({ 'open-session': true, 'navigate-to': false })),
    )
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('open-session')).toBe(true)
    expect(support.supported('navigate-to')).toBe(false)
    expect(request).toHaveBeenCalledWith('get-feature-support', { features: APP_FEATURES })
  })

  it('asks only for the gated contract catalog', () => {
    expect(APP_FEATURES).toEqual(['open-session', 'get-feature-support', 'navigate-to'])
  })

  it('reports a key missing from the answer as false', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve(answerWith({ 'open-session': true })))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('navigate-to')).toBe(false)
  })

  it('keeps answer fields the catalog does not know', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve(answerWith({ 'open-session': true, 'custom-future-key': false })),
    )
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.state()['custom-future-key']).toBe(false)
    expect(support.supported('open-session')).toBe(true)
  })

  it('exposes a reactive snapshot so readers re-render after the probe', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve(answerWith({ 'open-session': true, 'custom-future-key': true })),
    )
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))
    const snapshot = computed(() => support.state())

    expect(snapshot.value['open-session']).toBeUndefined()

    await support.probe()

    expect(snapshot.value['open-session']).toBe(true)
    expect(snapshot.value['custom-future-key']).toBe(true)
  })

  it('leaves every feature unknown without a feature map', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve({ errcode: 0, errmsg: '', data: {} }))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('open-session')).toBe('unknown')
    expect(support.supported('navigate-to')).toBe('unknown')
  })

  it('leaves every feature unknown on a failed query', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ errcode: -1, errmsg: 'invalid features', data: {} }),
    )
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('open-session')).toBe('unknown')
    expect(support.supported('navigate-to')).toBe('unknown')
  })

  it('leaves every feature unknown on an unparsable answer', async () => {
    // SAFETY: the native channel is untrusted I/O; this double returns a non-object payload.
    const { bridge } = bridgeDouble(() => Promise.resolve('garbage' as never))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('open-session')).toBe('unknown')
  })

  it('leaves every feature unknown when the answer never arrives', async () => {
    vi.useFakeTimers()
    const { bridge } = bridgeDouble(() => new Promise<NativeFeatureAnswer>(() => {}))
    const support = createFeatureSupport(
      source(() => Promise.resolve(bridge)),
      5_000,
    )

    const probing = support.probe()
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(probing).resolves.toBeUndefined()
    expect(support.supported('navigate-to')).toBe('unknown')
  })

  it('declines without asking when the environment has no App bridge', async () => {
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const support = createFeatureSupport(source(whenReady, () => false))

    await support.probe()

    expect(whenReady).not.toHaveBeenCalled()
    expect(support.supported('open-session')).toBe('unknown')
  })

  it('asks once however often the page probes', async () => {
    const { bridge, request } = bridgeDouble(() => Promise.resolve(answerWith({})))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await Promise.all([support.probe(), support.probe()])
    await support.probe()

    expect(request).toHaveBeenCalledTimes(1)
  })

  it('probes the bridge in simulated mode and answers from the debug answer', async () => {
    platform.android = false
    const { bridge, request } = bridgeDouble(() =>
      Promise.resolve(
        answerWith({ 'open-session': true, 'navigate-to': false, 'extra-key': true }),
      ),
    )
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith('get-feature-support', { features: APP_FEATURES })
    expect(support.supported('open-session')).toBe(true)
    expect(support.supported('navigate-to')).toBe(false)
    expect(support.state()['extra-key']).toBe(true)
  })

  it('falls back to the local fill in simulated mode when the probe times out', async () => {
    platform.android = false
    vi.useFakeTimers()
    const { bridge, request } = bridgeDouble(() => new Promise<NativeFeatureAnswer>(() => {}))
    const support = createFeatureSupport(
      source(() => Promise.resolve(bridge)),
      5_000,
    )

    const probing = support.probe()
    await vi.advanceTimersByTimeAsync(5_000)
    await probing

    expect(request).toHaveBeenCalledTimes(1)
    for (const key of APP_FEATURES) expect(support.supported(key)).toBe(true)
  })

  it('falls back to the local fill in simulated mode when the request rejects', async () => {
    platform.android = false
    const { bridge } = bridgeDouble(() => Promise.reject(new Error('bridge gone')))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    for (const key of APP_FEATURES) expect(support.supported(key)).toBe(true)
  })

  it('fills every feature true in simulated mode with no bridge and no request', async () => {
    platform.android = false
    const request = vi.fn()
    const whenReady = vi.fn(() => Promise.resolve<FeatureBridge>({ request }))
    const support = createFeatureSupport(source(whenReady, () => false))

    await support.probe()

    expect(whenReady).not.toHaveBeenCalled()
    expect(support.mode()).toBe('simulated')
    for (const key of APP_FEATURES) expect(support.supported(key)).toBe(true)
  })

  it('stays simulated on a native UA when the debug webview script is present', async () => {
    // SAFETY: jsdom-free runner; stub the one DOM probe the mode detection makes.
    vi.stubGlobal('document', { querySelector: () => ({}) })
    platform.debugWebview = true
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const support = createFeatureSupport(source(whenReady))

    await support.probe()

    expect(support.mode()).toBe('simulated')
    expect(support.supported('open-session')).toBe(true)
  })

  it('starts native on a native UA when the debug simulation is off', async () => {
    platform.debugWebview = true
    platform.simulationEnabled = false
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const support = createFeatureSupport(source(whenReady))

    await support.probe()

    expect(support.mode()).toBe('native')
    expect(support.supported('open-session')).toBe('unknown')
  })
})

describe('setFeatureOverride', () => {
  it('flips featureSupported per key and restores the base answer on null', async () => {
    platform.android = false
    await probeFeatureSupport()

    setFeatureOverride('open-session', false)
    expect(featureSupported('open-session')).toBe(false)
    expect(featureSupported('navigate-to')).toBe(true)

    setFeatureOverride('open-session', true)
    expect(featureSupported('open-session')).toBe(true)

    setFeatureOverride('open-session', null)
    expect(featureSupported('open-session')).toBe(true)
    expect(featureOverrides()).toEqual({})
  })

  it('keeps an override in memory in native mode while the answer stays native', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve(answerWith({ 'open-session': true })))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    setFeatureOverride('open-session', false)
    await support.probe()

    expect(support.mode()).toBe('native')
    expect(support.supported('open-session')).toBe(true)
    expect(featureOverrides()).toEqual({ 'open-session': false })
  })

  it('keeps an override set before the probe settles', async () => {
    platform.android = false
    setFeatureOverride('open-session', false)
    const support = createFeatureSupport({
      supported: () => true,
      whenReady: async () => ({
        request: async () => answerWith({ 'open-session': true, 'navigate-to': true }),
      }),
    })

    await support.probe()

    expect(support.supported('open-session')).toBe(false)
    expect(support.supported('navigate-to')).toBe(true)
  })
})
