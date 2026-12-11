// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { DEVICE_LOCATION_POLL_MS } from '~/composables/useDeviceRealtimeLocation'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/utils/bridge/location-bridge'
import { wgs84ToGcj02 } from '~/utils/coords'
import type { Device, DeviceFence, TrackFrequency, TrackPoint } from '~/utils/device-api'
import LocationPage from './location.vue'

// MapCanvas only needs the loader to resolve; the real SDK (and its script
// injection) stays out of jsdom entirely.
const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return {
    useAMap: () => ({
      ...useAMap(),
      loadAMap: loadAMapMock,
      // The geocoder never answers, so a panel keeps its address skeleton until
      // a test supplies a name; that is what makes "no skeleton" prove the
      // page skipped the lookup.
      reverseGeocode: () => new Promise<string>(() => {}),
    }),
  }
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
  getDeviceRealtimeLocation: vi.fn(),
  getRecentTrackPoint: vi.fn(),
}))

vi.mock('~/utils/device-api', () => apiMocks)

const openExternalUrlMock = vi.hoisted(() => vi.fn())

vi.mock('~/utils/external-navigation', () => ({ openExternalUrl: openExternalUrlMock }))

const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }))

vi.mock('~/composables/useToast', () => ({ useToast: () => toastMock }))

/** The phone's own fix, a few kilometres from the device's last track point. */
const FIX: BridgeLocation = {
  latitude: 22.66,
  longitude: 114.05,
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

const SHARED_MARKERS = '114.0668,22.6305;114.07,22.635'
const SHARED_TIME = new Date(2026, 11, 8, 10, 0, 0).getTime()
const SHARED_URL = `/devices/1848581/location?markers=${SHARED_MARKERS}&time=${SHARED_TIME}&coord=gcj02`
const SINGLE_SHARED_URL = `/devices/1848581/location?markers=114.0668,22.6305&time=${SHARED_TIME}&coord=gcj02`
const NAMED_SHARED_URL = `${SHARED_URL}&address-name=Riverside`

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  loadAMapMock.mockReset()
  locationSource.current = null
  openExternalUrlMock.mockReset()
  toastMock.showToast.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  vi.useRealTimers()
})

/** The current device marker: a redraw replaces the earlier generation. */
function deviceMarker(calls: FakeAmapCalls): MarkerCall | undefined {
  return calls.markers.filter((marker) => marker.title === 'Device location').at(-1)
}

/** One shared pin, found by the position the App sent; the latest draw wins. */
function pinAt(calls: FakeAmapCalls, lng: number, lat: number): MarkerCall | undefined {
  return calls.markers
    .filter((marker) => marker.position[0] === lng && marker.position[1] === lat)
    .at(-1)
}

/** The loop opens a session but never reports a fix, like the debug bridge. */
function createEmptyLocationSource(): RealtimeLocationSource {
  return {
    async permissions() {
      return { granted: true }
    },
    async start() {
      return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
    },
    async get() {
      return { errcode: 0, errmsg: 'ok', data: { coordType: 'gcj02', location: null } }
    },
  }
}

/** Mounts the page through the real router, query layer, and i18n messages. */
async function mountLocation(
  options: {
    mode?: TrackFrequency
    url?: string
    /** The device's realtime fix; RECENT by default. */
    fix?: TrackPoint | null
    source?: RealtimeLocationSource
    /** Fails the fence + realtime queries, as for a device this account cannot read. */
    deviceDataError?: boolean
    /** Leaves the fence + realtime queries pending forever. */
    deviceDataPending?: boolean
    /** Fails only the realtime query; the fence and map stay usable. */
    fixError?: boolean
    /** The fallback track point served while the realtime route fails. */
    fallbackFix?: TrackPoint | null
    /** The device's fence; null by default. */
    fence?: DeviceFence | null
  } = {},
) {
  const fake = createFakeAmap()
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
  if (options.deviceDataError) {
    apiMocks.getDeviceFence.mockRejectedValue(new Error('权限受限'))
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('权限受限'))
  } else if (options.deviceDataPending) {
    apiMocks.getDeviceFence.mockReturnValue(new Promise(() => {}))
    apiMocks.getDeviceRealtimeLocation.mockReturnValue(new Promise(() => {}))
  } else {
    apiMocks.getDeviceFence.mockResolvedValue(options.fence ?? null)
    if (options.fixError) {
      apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('位置不可用'))
    } else {
      apiMocks.getDeviceRealtimeLocation.mockResolvedValue(
        options.fix === undefined ? RECENT : options.fix,
      )
    }
  }
  apiMocks.getRecentTrackPoint.mockResolvedValue(options.fallbackFix ?? null)
  apiMocks.getDeviceTrackMode.mockResolvedValue(options.mode ?? 'high')
  locationSource.current = options.source ?? createFakeLocationSource(FIX)
  mounted = await mountPage(LocationPage, {
    path: '/devices/:id/location',
    url: options.url ?? '/devices/1848581/location',
  })
  await flush()
  await flush()
  return fake
}

/** The open point panel, if any. */
function panelEl(): HTMLElement | null {
  return mounted?.host.querySelector<HTMLElement>('[role="region"]') ?? null
}

function clickRail(label: string): void {
  mounted?.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click()
}

/** Where `point` sits after the last camera move, in pixels from the map's centre. */
function offsetFromCentre(calls: FakeAmapCalls, point: [number, number]) {
  return calls.maps.at(-1)?.lngLatToContainer(point)
}

/** Clicks one of the panel's action buttons; the tab chips may share its label. */
function clickAction(panel: HTMLElement | null, label: string): void {
  const button = [...(panel?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!button) throw new Error(`action "${label}" is missing`)
  button.click()
}

/** The panel's tab labels, in order. */
function tabLabels(panel: HTMLElement | null): string[] {
  return [...(panel?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])].map(
    (tab) => tab.textContent?.trim() ?? '',
  )
}

describe('location page plain view', () => {
  it('shows location, fence and settings in the plain rail', async () => {
    await mountLocation()

    const locationButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Location"]',
    )
    expect(locationButton?.textContent).toContain('Location')

    const fenceButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Add fence"]',
    )
    expect(fenceButton?.textContent).toContain('Fence')

    const settingsLink = mounted?.host.querySelector<HTMLAnchorElement>(
      'a[aria-label="Track reporting settings"]',
    )
    expect(settingsLink?.textContent).toContain('Settings')

    // The shared-point tools belong to the SOS view only.
    expect(mounted?.host.querySelector('[aria-label="Share"]')).toBeNull()
  })

  it('refreshes and focuses the device from the Location rail tool', async () => {
    const fake = await mountLocation()
    const next: TrackPoint = { ...RECENT, lng: 114.07, lat: 22.655, time: '2026-12-07 10:05:10' }
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(next)

    clickRail('Location')
    await flush()
    await flush()

    expect(apiMocks.getDeviceRealtimeLocation).toHaveBeenCalledTimes(2)
    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    expect(toastMock.showToast).not.toHaveBeenCalled()
    const pixel = offsetFromCentre(fake.calls, [next.lng, next.lat])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-137)
  })

  it('moves the marker on a poll without moving the camera', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
    apiMocks.getDeviceFence.mockResolvedValue(null)
    apiMocks.getDeviceTrackMode.mockResolvedValue('high')
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(RECENT)
    locationSource.current = createFakeLocationSource(FIX)
    // Only the poll's timer is faked, so the mount's own flush still runs.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    mounted = await mountPage(LocationPage, {
      path: '/devices/:id/location',
      url: '/devices/1848581/location',
    })
    await flush()
    await flush()
    const centers = fake.calls.setCenters.length

    const next: TrackPoint = { ...RECENT, lng: 114.07, lat: 22.655, time: '2026-12-07 10:05:10' }
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(next)
    vi.advanceTimersByTime(DEVICE_LOCATION_POLL_MS)
    await flush()
    await flush()

    expect(deviceMarker(fake.calls)?.position).toEqual([114.07, 22.655])
    expect(fake.calls.setCenters).toHaveLength(centers)
  })

  it('draws a WGS-84 fix at its GCJ-02 position', async () => {
    const fake = await mountLocation({ fix: { ...RECENT, coordType: 1 } })
    const converted = wgs84ToGcj02(RECENT.lng, RECENT.lat)

    expect(deviceMarker(fake.calls)?.position).toEqual([converted.lng, converted.lat])
  })

  it('leaves the fence and map when only the realtime fix fails', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ fence, fixError: true })

    expect(fake.calls.maps).toHaveLength(1)
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
    expect(deviceMarker(fake.calls)).toBeUndefined()
    expect(mounted?.host.textContent).not.toContain('位置不可用')
    expect(mounted?.host.textContent).not.toContain('Try again')
  })

  it('falls back to the day last track point while the realtime route fails', async () => {
    const fallback: TrackPoint = {
      ...RECENT,
      lng: 114.06,
      lat: 22.647,
      time: '2026-12-07 09:00:00',
    }
    const fake = await mountLocation({ fixError: true, fallbackFix: fallback })
    await flush()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)
    expect(deviceMarker(fake.calls)?.position).toEqual([114.06, 22.647])
  })

  it('keeps the map usable when the realtime answer is null', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ fence, fix: null })
    await flush()

    expect(fake.calls.maps).toHaveLength(1)
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
    expect(deviceMarker(fake.calls)).toBeUndefined()
    expect(apiMocks.getRecentTrackPoint).not.toHaveBeenCalled()
    expect(mounted?.host.textContent).not.toContain('Try again')
  })

  it('toasts when the location tool finds no fix', async () => {
    await mountLocation({ fix: null })
    clickRail('Location')
    await flush()
    await flush()

    expect(toastMock.showToast).toHaveBeenCalledWith('No device location yet', { type: 'info' })
    expect(panelEl()?.getAttribute('aria-label')).not.toBe('Device location')
  })

  it('starts as the collapsed strip on the plain page', async () => {
    await mountLocation()

    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
  })

  it('opens the device panel with its actions from the device marker', async () => {
    const fake = await mountLocation()
    const marker = deviceMarker(fake.calls)
    expect(marker).toBeDefined()

    for (const handler of marker?.clickHandlers ?? []) handler()
    await flush()

    const panel = panelEl()
    expect(panel).not.toBeNull()
    expect(panel?.getAttribute('aria-label')).toBe('Device location')
    expect(tabLabels(panel)).toEqual(['My location', 'Device location'])
    expect(panel?.textContent).toContain('10:05:00')
    expect(panel?.querySelectorAll('.modal-action')).toHaveLength(1)
    expect(panel?.textContent).toContain('Navigate to them')
  })

  it('shows the fence warning while reporting is off', async () => {
    await mountLocation({ mode: 'off' })

    expect(mounted?.host.textContent).toContain(
      'Track reporting is off, so the electronic fence cannot take effect.',
    )
  })

  it('focuses the device point above the panel when its panel opens', async () => {
    const fake = await mountLocation()
    fake.calls.zoomCenters.length = 0

    deviceMarker(fake.calls)?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()).not.toBeNull()
    const pixel = offsetFromCentre(fake.calls, [114.061, 22.648])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-137)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('switches to the phone fix from the My location tab without actions', async () => {
    const fake = await mountLocation()
    deviceMarker(fake.calls)?.clickHandlers[0]?.()
    await flush()

    panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[0]?.click()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('My location')
    expect(panelEl()?.querySelectorAll('.modal-action')).toHaveLength(0)
    const pixel = offsetFromCentre(fake.calls, [114.05, 22.66])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-137)
  })

  it('opens the fence tab from the fence circle and shows its radius', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ fence })

    fake.calls.circleCalls.at(-1)?.clickHandlers[0]?.()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('Fence location')
    expect(tabLabels(panel)).toEqual(['My location', 'Device location', 'Fence location'])
    expect(panel?.textContent).toContain('Fence radius')
    expect(panel?.textContent).toContain('300 m')
    expect(panel?.querySelectorAll('.modal-action')).toHaveLength(1)
  })

  it('opens the My location tab from the viewer dot', async () => {
    const fake = await mountLocation()
    fake.calls.markers.find((marker) => marker.title === 'My location')?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('My location')
  })

  it('reports a failed device query instead of the map', async () => {
    await mountLocation({ deviceDataError: true })

    expect(mounted?.host.textContent).toContain('权限受限')
    expect(mounted?.host.textContent).toContain('Try again')
  })
})

describe('location page shared view', () => {
  it('opens the main shared point on entry and folds to the Location and Share rail', async () => {
    const fake = await mountLocation({ url: SHARED_URL })

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('SOS location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('1/2')
    // The open sheet owns the map bottom, so the rail waits for the fold.
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Share"]')).toBeNull()

    expect(pinAt(fake.calls, 114.0668, 22.6305)).toBeDefined()
    expect(pinAt(fake.calls, 114.07, 22.635)).toBeDefined()

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    expect(mounted?.host.querySelector('button[aria-label="Location"]')).not.toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Share"]')).not.toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Add fence"]')).toBeNull()
    expect(mounted?.host.querySelector('a[aria-label="Track reporting settings"]')).toBeNull()
  })

  it('shows the full date and no counter for a lone shared point', async () => {
    await mountLocation({ url: SINGLE_SHARED_URL })

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('SOS location')
    expect(panel?.textContent).toContain('2026-12-08 10:00:00')
    expect(panel?.textContent).not.toContain('1/1')
  })

  it('opens the first shared point from the Location tool', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    fake.calls.mapHandlers.click?.[0]?.()
    await flush()
    clickRail('Location')
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('SOS location')
    expect(tabLabels(panel)).toEqual(['My location', 'Device location', 'SOS location'])
    expect(panel?.textContent).toContain('1/2')
    expect(panel?.textContent).toContain('Navigate to them')
  })

  it('folds the sheet to its strip when the map is tapped and opens it from the grabber', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    // The sheet never closes: it folds until only the grabber strip is in view.
    expect(panelEl()).not.toBeNull()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).not.toBeNull()

    fake.calls.zoomCenters.length = 0
    panelEl()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()

    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).toBeNull()
    // Unfolding brings the shown point back into the band.
    const pixel = offsetFromCentre(fake.calls, [114.0668, 22.6305])
    expect(pixel?.getY()).toBeCloseTo(-137)
  })

  it('opens the matching shared point from a pin', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    pinAt(fake.calls, 114.07, 22.635)?.clickHandlers[0]?.()
    await flush()

    const panel = panelEl()
    // Only the first point carries the App's time, so this one has no time line.
    expect(panel?.getAttribute('aria-label')).toBe('SOS location')
    expect(panel?.textContent).not.toContain('10:00:00')
    expect(panel?.textContent).toContain('2/2')
    expect(panel?.textContent).toContain('Navigate to them')
  })

  it('steps the SOS points and keeps the pin and camera in sync', async () => {
    const fake = await mountLocation({ url: SHARED_URL })

    const next = [...panelEl()!.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Next'),
    )
    expect(panelEl()?.textContent).toContain('1/2')
    next?.click()
    await flush()

    expect(panelEl()?.textContent).toContain('2/2')
    // The second pin is raised; the first opened as the page's default at the
    // raised layer, so stepping only lowers it.
    expect(pinAt(fake.calls, 114.07, 22.635)?.zIndexes).toEqual([120])
    expect(pinAt(fake.calls, 114.0668, 22.6305)?.zIndexes).toEqual([110])
    const pixel = offsetFromCentre(fake.calls, [114.07, 22.635])
    expect(pixel?.getY()).toBeCloseTo(-137)
  })

  it('shows the entry-supplied address name without a reverse-geocode skeleton', async () => {
    await mountLocation({ url: NAMED_SHARED_URL })

    const panel = panelEl()
    expect(panel?.textContent).toContain('Riverside')
    // The geocoder never answers in these tests, so only a skipped lookup can
    // leave the panel without its skeleton.
    expect(panel?.querySelector('[data-address-skeleton]')).toBeNull()
  })

  it('shows the reverse-geocode skeleton without an address name', async () => {
    await mountLocation({ url: SHARED_URL })

    expect(panelEl()?.querySelector('[data-address-skeleton]')).not.toBeNull()
  })

  it('opens the device panel from the device marker and from the Share tool', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    deviceMarker(fake.calls)?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    expect(panelEl()?.textContent).toContain('My location')
    expect(panelEl()?.textContent).toContain('Navigate to them')

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()
    clickRail('Share')
    await flush()
    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
  })

  it('disables Share when the device has no realtime fix', async () => {
    const fake = await mountLocation({ url: SHARED_URL, fix: null })
    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    const share = mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Share"]')
    expect(share?.disabled).toBe(true)
  })

  it('moves the camera to the phone fix from the My location tab in the shared view', async () => {
    const fake = await mountLocation({ url: SHARED_URL })

    const myTab = [...panelEl()!.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === 'My location',
    )
    myTab?.click()
    await flush()

    // The open sheet covers the map's bottom and the pill its top, so the fix lands between them.
    const pixel = offsetFromCentre(fake.calls, [114.05, 22.66])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-137)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('navigates to the panel point with the phone fix as the start', async () => {
    await mountLocation({ url: SHARED_URL })

    clickAction(panelEl(), 'Navigate to them')

    expect(openExternalUrlMock).toHaveBeenCalledWith(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&from=114.050000,22.660000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('omits the start point without a phone fix', async () => {
    await mountLocation({ url: SHARED_URL, source: createEmptyLocationSource() })

    clickAction(panelEl(), 'Navigate to them')

    expect(openExternalUrlMock).toHaveBeenCalledWith(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('hides the fence warning in the shared view', async () => {
    await mountLocation({ url: SHARED_URL, mode: 'off' })

    expect(mounted?.host.textContent).not.toContain('Track reporting is off')
  })

  it('draws the pins although the device data fails', async () => {
    const fake = await mountLocation({ url: SHARED_URL, deviceDataError: true })

    // An SOS recipient may not manage the device; the pins ride in the URL.
    expect(pinAt(fake.calls, 114.0668, 22.6305)).toBeDefined()
    expect(pinAt(fake.calls, 114.07, 22.635)).toBeDefined()
    expect(mounted?.host.textContent).not.toContain('权限受限')

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).not.toBeNull()
    expect(
      mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Share"]')?.disabled,
    ).toBe(true)
  })

  it('draws the pins before the device data lands', async () => {
    const fake = await mountLocation({ url: SHARED_URL, deviceDataPending: true })

    expect(pinAt(fake.calls, 114.0668, 22.6305)).toBeDefined()
    expect(mounted?.host.textContent).not.toContain('Loading…')
  })

  it('centres the device point when the device panel opens', async () => {
    const fake = await mountLocation({ url: SHARED_URL })

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()
    clickRail('Share')
    await flush()

    const pixel = offsetFromCentre(fake.calls, [114.061, 22.648])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-137)
  })
})
