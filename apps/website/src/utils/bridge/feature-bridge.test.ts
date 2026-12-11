import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  APP_FEATURES,
  createFeatureSupport,
  type FeatureBridge,
  type NativeFeatureAnswer,
  type NativeFeatureSource,
} from './feature-bridge'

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

afterEach(() => {
  vi.useRealTimers()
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

  it('reports a key missing from the answer as false', async () => {
    const { bridge } = bridgeDouble(() => Promise.resolve(answerWith({ 'open-session': true })))
    const support = createFeatureSupport(source(() => Promise.resolve(bridge)))

    await support.probe()

    expect(support.supported('navigate-to')).toBe(false)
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
})
