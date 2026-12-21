// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { useAMap } from '~/composables/useAMap'
import { createFakeAmap } from '~/test/fake-amap'

interface FakeAmapHolder {
  current: { amap: unknown } | null
}

const fakeAmapHolder = vi.hoisted((): FakeAmapHolder => ({ current: null }))

vi.mock('@amap/amap-jsapi-loader', () => ({
  load: async () => fakeAmapHolder.current?.amap,
}))

vi.stubEnv('VITE_AMAP_KEY', 'test-key')
vi.stubEnv('VITE_AMAP_SECURITY_CODE', 'test-code')

afterEach(() => {
  vi.useRealTimers()
  fakeAmapHolder.current = null
})

describe('reverseGeocode retry chain', () => {
  it('rejects after the bounded chain when every attempt fails', async () => {
    const fake = createFakeAmap(true, [{ status: 'error' }])
    fakeAmapHolder.current = fake
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const { reverseGeocode } = useAMap()
    const pending = reverseGeocode({ lng: 114.06, lat: 22.62 })
    const assertion = expect(pending).rejects.toThrow('Reverse geocode failed')
    await vi.advanceTimersByTimeAsync(20000)
    await assertion
    expect(warn.mock.calls.length).toBeGreaterThanOrEqual(1)
    warn.mockRestore()
  })

  it('resolves with the address once an attempt succeeds', async () => {
    const fake = createFakeAmap(true, [
      { status: 'error' },
      { status: 'complete', address: '坂田街道' },
    ])
    fakeAmapHolder.current = fake
    vi.useFakeTimers()

    const { reverseGeocode } = useAMap()
    const pending = reverseGeocode({ lng: 114.06, lat: 22.62 })
    const assertion = expect(pending).resolves.toBe('坂田街道')
    await vi.advanceTimersByTimeAsync(20000)
    await assertion
  })
})
