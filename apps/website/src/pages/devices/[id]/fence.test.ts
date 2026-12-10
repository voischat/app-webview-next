// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { AMapClickEvent } from '~/composables/useAMap'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/utils/bridge/location-bridge'
import { wgs84ToGcj02 } from '~/utils/coords'
import type { TrackPoint } from '~/utils/device-api'
import FencePage from './fence.vue'

// MapCanvas only needs the loader to resolve; the real SDK (and its script
// injection) stays out of jsdom entirely.
const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return { useAMap: () => ({ ...useAMap(), loadAMap: loadAMapMock }) }
})

/** The transport `createPageLocationSource` hands the page; each test fills it. */
const locationSource = vi.hoisted(() => ({
  // SAFETY: the slot starts empty and only this file's mounts write a source.
  current: null as RealtimeLocationSource | null,
}))

vi.mock('~/composables/useRealtimeLocation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/composables/useRealtimeLocation')>()
  return {
    ...actual,
    createPageLocationSource: () => locationSource.current,
  }
})

const apiMocks = vi.hoisted(() => ({
  getDeviceDetail: vi.fn(),
  getDeviceTrack: vi.fn(),
  getDeviceRealtimeLocation: vi.fn(),
  getRecentTrackPoint: vi.fn(),
  getDeviceFence: vi.fn(),
  setDeviceFence: vi.fn(),
  deleteDeviceFence: vi.fn(),
}))

vi.mock('~/utils/device-api', () => apiMocks)

/** The phone's own fix; the editor draws it while the centre stays a free pick. */
const FIX: BridgeLocation = {
  latitude: 22.648,
  longitude: 114.061,
  accuracy: 15,
  altitude: null,
  speed: null,
  bearing: null,
  time: Date.parse('2026-12-07T10:05:00Z'),
  name: null,
  address: null,
}

const DEVICE_FIX: TrackPoint = {
  lng: 114.061,
  lat: 22.648,
  time: '2026-12-07 10:05:00',
  radius: 20,
  coordType: 0,
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  loadAMapMock.mockReset()
  locationSource.current = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
})

/** The markers recorded with the viewer-location title. */
function meMarkers(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
}

/** A promise a test settles after the page has already rendered. */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** Mounts the page through the real router, query layer, and i18n messages. */
async function mountFence(
  options: {
    fix?: TrackPoint | null
    answer?: Promise<TrackPoint | null>
    realtimeError?: boolean
    fallbackFix?: TrackPoint | null
  } = {},
) {
  const fake = createFakeAmap()
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceFence.mockResolvedValue(null)
  if (options.realtimeError) {
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('404'))
  } else {
    apiMocks.getDeviceRealtimeLocation.mockReturnValue(
      options.answer ?? Promise.resolve(options.fix ?? null),
    )
  }
  apiMocks.getRecentTrackPoint.mockResolvedValue(options.fallbackFix ?? null)
  locationSource.current = createFakeLocationSource(FIX)
  mounted = await mountPage(FencePage, {
    path: '/devices/:id/fence',
    url: '/devices/1848581/fence',
  })
  await flush()
  await flush()
  return fake
}

describe('fence editor location wiring', () => {
  it('draws the phone fix as a bubbled me marker', async () => {
    const fake = await mountFence()

    const markers = meMarkers(fake.calls)
    expect(markers).toHaveLength(1)
    expect(markers[0]?.position).toEqual([114.061, 22.648])
    // The editor picks the centre anywhere, so the viewer dot must not swallow taps.
    expect(markers[0]?.bubble).toBe(true)
  })

  it('centres the camera on the fix from the locate-me button', async () => {
    const fake = await mountFence()

    const locate = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="My location"]',
    )
    expect(locate).not.toBeNull()
    if (!locate) throw new Error('locate-me button is missing')

    fake.calls.setCenters.length = 0
    locate.click()

    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
  })

  it('seeds the centre from the realtime fix when no fence is stored', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX })

    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
    // Seeding places the map; the 围栏中心 row stays empty until a real pick.
    expect(mounted?.host.textContent).not.toContain('114.06100')
  })

  it('converts a WGS-84 fix before seeding', async () => {
    const fake = await mountFence({ fix: { ...DEVICE_FIX, coordType: 1 } })
    const converted = wgs84ToGcj02(DEVICE_FIX.lng, DEVICE_FIX.lat)

    expect(fake.calls.setCenters.at(-1)).toEqual([converted.lng, converted.lat])
  })

  it('seeds from the day last track point when the realtime route fails', async () => {
    const fake = await mountFence({ realtimeError: true, fallbackFix: DEVICE_FIX })
    await flush()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)
    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
  })

  it('never lets a late fix overwrite a confirmed pick', async () => {
    const answer = deferred<TrackPoint | null>()
    const fake = await mountFence({ answer: answer.promise })

    // SAFETY: the fake map merges this lnglat into the event its handler sees.
    const pick = { lnglat: { lng: 114.07, lat: 22.65 } } as AMapClickEvent
    fake.calls.mapHandlers.click?.[0]?.(pick)
    await flush()
    const confirm = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    expect(confirm).toBeDefined()
    confirm?.click()
    await flush()

    answer.resolve(DEVICE_FIX)
    await flush()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    const stillPending = [
      ...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? []),
    ].some((button) => button.textContent?.trim() === 'Confirm')
    expect(stillPending).toBe(false)
  })
})
