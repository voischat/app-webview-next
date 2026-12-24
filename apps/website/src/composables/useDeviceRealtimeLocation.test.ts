// @vitest-environment jsdom
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp, nextTick, shallowRef, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { TrackPoint } from '~/api/device'
import { DEVICE_LOCATION_POLL_MS, useDeviceRealtimeLocation } from './useDeviceRealtimeLocation'

const apiMocks = vi.hoisted(() => ({
  getDeviceRealtimeLocation: vi.fn(),
  getRecentTrackPoint: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const FIX: TrackPoint = {
  lng: 114.061,
  lat: 22.648,
  time: '2026-12-07 10:05:00',
  radius: 20,
  coordType: 0,
}

const NEXT: TrackPoint = { ...FIX, lng: 114.07, lat: 22.655, time: '2026-12-07 10:05:10' }

let visibility: DocumentVisibilityState = 'visible'
const apps: App[] = []

function mountRealtime(initialId: number | null = 7) {
  const deviceId = shallowRef<number | null>(initialId)
  let api!: ReturnType<typeof useDeviceRealtimeLocation>
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      api = useDeviceRealtimeLocation(deviceId)
      return () => null
    },
  })
  app.use(createPinia())
  app.use(PiniaColada)
  app.mount(host)
  apps.push(app)
  return { deviceId, api }
}

async function settle(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await Promise.resolve()
}

function setVisibility(next: DocumentVisibilityState): void {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
})

afterEach(() => {
  for (const app of apps.splice(0)) app.unmount()
  Reflect.deleteProperty(document, 'visibilityState')
  visibility = 'visible'
  vi.useRealTimers()
  apiMocks.getDeviceRealtimeLocation.mockReset()
  apiMocks.getRecentTrackPoint.mockReset()
})

describe('useDeviceRealtimeLocation', () => {
  it('fetches the device fix through the realtime endpoint', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(FIX)
    const { api } = mountRealtime(7)
    await settle()
    await settle()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledWith(7)
    expect(api.lastFix.value).toEqual(FIX)
  })

  it('refetches on every poll tick', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(FIX)
    mountRealtime(7)
    await settle()
    await settle()
    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(DEVICE_LOCATION_POLL_MS)
    await settle()
    await settle()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledTimes(2)
  })

  it('pauses while hidden and refetches at once when visible again', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(FIX)
    mountRealtime(7)
    await settle()
    await settle()

    setVisibility('hidden')
    await nextTick()
    vi.advanceTimersByTime(DEVICE_LOCATION_POLL_MS * 3)
    await settle()
    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledTimes(1)

    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(NEXT)
    setVisibility('visible')
    await settle()
    await settle()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledTimes(2)
  })

  it('keeps the last fix when a poll answers null', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(FIX)
    const { api } = mountRealtime(7)
    await settle()
    await settle()
    expect(api.lastFix.value).toEqual(FIX)

    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(null)
    await api.refetch()
    await settle()

    expect(api.lastFix.value).toEqual(FIX)
  })

  it('keeps a null answer as no fix and never starts the fallback', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(null)
    const { api } = mountRealtime(7)
    await settle()
    await settle()

    expect(api.lastFix.value).toBeNull()
    expect(apiMocks.getRecentTrackPoint).not.toHaveBeenCalled()
  })

  it('drops the previous device fix when the device changes', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(FIX)
    const { api, deviceId } = mountRealtime(7)
    await settle()
    await settle()
    expect(api.lastFix.value).toEqual(FIX)

    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(null)
    deviceId.value = 8
    await settle()
    await settle()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenLastCalledWith(8)
    expect(api.lastFix.value).toBeNull()
  })

  it('drops a refetch result that resolves after the device changed', async () => {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValueOnce(FIX)
    const { api, deviceId } = mountRealtime(7)
    await settle()
    await settle()
    expect(api.lastFix.value).toEqual(FIX)

    let resolveOld!: (value: TrackPoint | null) => void
    apiMocks.getDeviceRealtimeLocation.mockImplementationOnce(
      () =>
        new Promise<TrackPoint | null>((resolve) => {
          resolveOld = resolve
        }),
    )
    const refreshing = api.refresh()
    await settle()
    apiMocks.getDeviceRealtimeLocation.mockResolvedValueOnce(null)
    deviceId.value = 8
    await settle()
    await settle()
    resolveOld(FIX)
    await refreshing
    await settle()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenLastCalledWith(8)
    expect(api.lastFix.value).toBeNull()
  })

  it('falls back to the day last track point when the realtime route fails', async () => {
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('404 page not found'))
    apiMocks.getRecentTrackPoint.mockResolvedValue(FIX)
    const { api } = mountRealtime(7)
    await settle()
    await settle()
    await settle()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(7)
    expect(api.lastFix.value).toEqual(FIX)
  })

  it('prefers the realtime fix once the route answers again', async () => {
    apiMocks.getDeviceRealtimeLocation
      .mockRejectedValueOnce(new Error('404 page not found'))
      .mockResolvedValue(NEXT)
    apiMocks.getRecentTrackPoint.mockResolvedValue(FIX)
    const { api } = mountRealtime(7)
    await settle()
    await settle()
    await settle()
    expect(api.lastFix.value).toEqual(FIX)

    await api.refetch()
    await settle()
    await settle()

    expect(api.lastFix.value).toEqual(NEXT)
  })

  it('refreshes the fallback from the manual refresh while realtime stays down', async () => {
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('404 page not found'))
    apiMocks.getRecentTrackPoint.mockResolvedValue(FIX)
    const { api } = mountRealtime(7)
    await settle()
    await settle()
    await settle()
    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledTimes(1)

    apiMocks.getRecentTrackPoint.mockResolvedValue(NEXT)
    await api.refresh()
    await settle()
    await settle()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledTimes(2)
    expect(api.lastFix.value).toEqual(NEXT)
  })
})
