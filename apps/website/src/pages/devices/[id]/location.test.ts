// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/utils/bridge/location-bridge'
import type { Device, TrackFrequency, TrackPoint } from '~/utils/device-api'
import LocationPage from './location.vue'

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
  getDeviceFence: vi.fn(),
  getDeviceTrackMode: vi.fn(),
  getRecentTrackPoint: vi.fn(),
}))

vi.mock('~/utils/device-api', () => apiMocks)

/** The phone's own fix, near the device's last track point. */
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

const DEVICE: Device = {
  userId: 1848581,
  userNum: 'WL',
  nick: 'WL',
  avatar: '',
  product: '',
  imei: '',
  version: '',
  sdkVersion: '',
  activatedAt: '',
  online: true,
  battery: 0,
  shareLocation: false,
  locationSupport: true,
  reminderSupport: true,
  emergencySupport: true,
  simCard: null,
}

const RECENT: TrackPoint = {
  lng: 114.061,
  lat: 22.648,
  time: '2026-12-07 10:05:00',
  radius: 0,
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

/** The marker recorded with the device-location title. */
function deviceMarker(calls: FakeAmapCalls): MarkerCall | undefined {
  return calls.markers.find((marker) => marker.title === 'Device location')
}

/** Mounts the page through the real router, query layer, and i18n messages. */
async function mountLocation(options: { mode?: TrackFrequency } = {}) {
  const fake = createFakeAmap()
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
  apiMocks.getDeviceFence.mockResolvedValue(null)
  apiMocks.getDeviceTrackMode.mockResolvedValue(options.mode ?? 'high')
  apiMocks.getRecentTrackPoint.mockResolvedValue(RECENT)
  locationSource.current = createFakeLocationSource(FIX)
  mounted = await mountPage(LocationPage, {
    path: '/devices/:id/location',
    url: '/devices/1848581/location',
  })
  await flush()
  await flush()
  return fake
}

describe('location page plain view', () => {
  it('shows the fence and settings rail', async () => {
    await mountLocation()

    const fenceButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Add fence"]',
    )
    expect(fenceButton?.textContent).toContain('Fence')

    const settingsLink = mounted?.host.querySelector<HTMLAnchorElement>(
      'a[aria-label="Track reporting settings"]',
    )
    expect(settingsLink?.textContent).toContain('Settings')

    // The shared-point tools belong to the SOS view only.
    expect(mounted?.host.querySelector('[aria-label="Location"]')).toBeNull()
    expect(mounted?.host.querySelector('[aria-label="Share"]')).toBeNull()
  })

  it('opens the device panel from the device marker with no action buttons', async () => {
    const fake = await mountLocation()
    const marker = deviceMarker(fake.calls)
    expect(marker).toBeDefined()

    for (const handler of marker?.clickHandlers ?? []) handler()
    await flush()

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('aria-label')).toBe('Track point at 10:05:00')
    // Only the close button: the plain device panel carries no actions.
    expect(panel?.querySelectorAll('button')).toHaveLength(1)
    expect(panel?.textContent).not.toContain('My location')
    expect(panel?.textContent).not.toContain('Navigate to them')
  })

  it('shows the fence warning while reporting is off', async () => {
    await mountLocation({ mode: 'off' })

    expect(mounted?.host.textContent).toContain(
      'Track reporting is off, so the electronic fence cannot take effect.',
    )
  })
})
