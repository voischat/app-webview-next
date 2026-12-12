import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  createNavigateTo,
  type NavigateBridge,
  type NavigateToRequest,
  type NativeNavigateAnswer,
  type NativeNavigateSource,
} from './navigation-bridge'

const request: NavigateToRequest = {
  longitude: 114.0668,
  latitude: 22.6305,
  coordType: 'gcj02',
  name: '深圳市南山区科技园',
  address: '广东省深圳市南山区',
}

function bridgeDouble(answer: () => Promise<NativeNavigateAnswer>) {
  const request = vi.fn(answer)
  const bridge: NavigateBridge = { request }
  return { bridge, request }
}

function source(
  whenReady: () => Promise<NavigateBridge | undefined>,
  supported = () => true,
): NativeNavigateSource {
  return { supported, whenReady }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createNavigateTo', () => {
  it('navigates through the App and sends the flat request', async () => {
    const { bridge, request: nativeRequest } = bridgeDouble(() =>
      Promise.resolve({ errcode: 0, errmsg: '' }),
    )
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: true })
    expect(nativeRequest).toHaveBeenCalledWith('navigate-to', {
      longitude: 114.0668,
      latitude: 22.6305,
      coordType: 'gcj02',
      name: '深圳市南山区科技园',
      address: '广东省深圳市南山区',
    })
  })

  it('reports a build that dispatches no handler for the type', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ errcode: -1, errmsg: 'Unsupported type: navigate-to' }),
    )
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'unsupported' })
  })

  it('reports the iOS unknown-action envelope as unsupported', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ success: false, message: 'Unknown action' }),
    )
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'unsupported' })
  })

  it('reports a native navigation error as a failure', async () => {
    const { bridge } = bridgeDouble(() =>
      Promise.resolve({ errcode: -1, errmsg: 'navigation unavailable' }),
    )
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'failed' })
  })

  it('reports an unparsable answer as a failure', async () => {
    // SAFETY: the native channel is untrusted I/O; this double returns a non-object payload.
    const { bridge } = bridgeDouble(() => Promise.resolve('garbage' as never))
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'failed' })
  })

  it('reports a rejected request as a failure', async () => {
    const { bridge } = bridgeDouble(() => Promise.reject(new Error('bridge tore down')))
    const navigate = createNavigateTo(source(() => Promise.resolve(bridge)))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'failed' })
  })

  it('times out when the bridge never answers', async () => {
    vi.useFakeTimers()
    const { bridge } = bridgeDouble(() => new Promise<NativeNavigateAnswer>(() => {}))
    const navigate = createNavigateTo(
      source(() => Promise.resolve(bridge)),
      5_000,
    )

    const navigating = navigate(request)
    await vi.advanceTimersByTimeAsync(5_000)

    await expect(navigating).resolves.toEqual({ ok: false, reason: 'timeout' })
  })

  it('declines without asking when the environment has no App bridge', async () => {
    const whenReady = vi.fn(() => Promise.resolve(undefined))
    const navigate = createNavigateTo(source(whenReady, () => false))

    await expect(navigate(request)).resolves.toEqual({ ok: false, reason: 'unavailable' })
    expect(whenReady).not.toHaveBeenCalled()
  })
})
