// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { DEVICE_LOCATION_POLL_MS } from '~/composables/useDeviceRealtimeLocation'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/bridge/location-bridge'
import { LOCATION_ERR_PERMISSION_DENIED } from '~/bridge/location-bridge'
import { circleBounds, wgs84ToGcj02 } from '~/utils/geo/coords'
import type { Device, DeviceFence, Frequency, TrackPoint } from '~/api/device'
import LocationPage from './location.vue'

const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return {
    useAMap: () => ({
      ...useAMap(),
      loadAMap: loadAMapMock,
      reverseGeocode: () => new Promise<string>(() => {}),
    }),
  }
})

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
  setDeviceFence: vi.fn(),
  deleteDeviceFence: vi.fn(),
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
  getDeviceRealtimeLocation: vi.fn(),
  getRecentTrackPoint: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const navigateFeature = vi.hoisted(() => {
  let supported: boolean | 'unknown' = 'unknown'
  return {
    get supported() {
      return supported
    },
    set supported(value: boolean | 'unknown') {
      supported = value
    },
  }
})

vi.mock('~/bridge/feature-bridge', () => ({
  probeFeatureSupport: vi.fn(async () => {}),
  featureSupported: (key: string) =>
    key === 'navigate-to' ? navigateFeature.supported : 'unknown',
}))

const toastMock = vi.hoisted(() => ({ showToast: vi.fn() }))

vi.mock('~/composables/useToast', () => ({ useToast: () => toastMock }))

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

const originalInnerWidth = window.innerWidth

beforeEach(() => {
  window.innerWidth = 375
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  loadAMapMock.mockReset()
  locationSource.current = null
  navigateFeature.supported = 'unknown'
  toastMock.showToast.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  vi.useRealTimers()
  window.innerWidth = originalInnerWidth
})

function deviceMarker(calls: FakeAmapCalls): MarkerCall | undefined {
  return calls.markers.filter((marker) => marker.title === 'Device location').at(-1)
}

function centreMarker(calls: FakeAmapCalls): MarkerCall | undefined {
  return calls.markers.filter((marker) => marker.title === 'Fence centre').at(-1)
}

function markerText(marker: MarkerCall | undefined): string {
  const content = marker?.content
  return content instanceof HTMLElement ? (content.textContent?.trim() ?? '') : ''
}

function pinAt(calls: FakeAmapCalls, lng: number, lat: number): MarkerCall | undefined {
  return calls.markers
    .filter((marker) => marker.position[0] === lng && marker.position[1] === lat)
    .at(-1)
}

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

async function mountLocation(
  options: {
    mode?: Frequency
    url?: string
    fix?: TrackPoint | null
    source?: RealtimeLocationSource
    deviceDataError?: boolean
    deviceDataPending?: boolean
    fixError?: boolean
    fallbackFix?: TrackPoint | null
    fence?: DeviceFence | null
    fencePromise?: Promise<DeviceFence | null>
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
  } else if (options.fencePromise) {
    apiMocks.getDeviceFence.mockReturnValue(options.fencePromise)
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
  apiMocks.getDeviceFenceAlertMode.mockResolvedValue(options.mode ?? 'high')
  locationSource.current = options.source ?? createFakeLocationSource(FIX)
  mounted = await mountPage(LocationPage, {
    path: '/devices/:id/location',
    url: options.url ?? '/devices/1848581/location',
  })
  await flush()
  await flush()
  return fake
}

function panelEl(): HTMLElement | null {
  return mounted?.host.querySelector<HTMLElement>('[role="region"]') ?? null
}

function clickRail(label: string): void {
  mounted?.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)?.click()
}

function offsetFromCentre(calls: FakeAmapCalls, point: [number, number]) {
  return calls.maps.at(-1)?.lngLatToContainer(point)
}

function expectCircleFitted(
  calls: FakeAmapCalls,
  circle: { lng: number; lat: number; radius: number },
  avoid: number[] = [40, 350, 40, 40],
): void {
  const [west, south, east, north] = circleBounds(circle)
  const fitted = calls.bounds.at(-1)
  expect(fitted?.southWest).toEqual([west, south])
  expect(fitted?.northEast).toEqual([east, north])
  expect(fitted?.avoid).toEqual(avoid)
}

function clickAction(panel: HTMLElement | null, label: string): void {
  const button = [...(panel?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
    (candidate) => candidate.textContent?.trim() === label,
  )
  if (!button) throw new Error(`action "${label}" is missing`)
  button.click()
}

function retryActionButton(): HTMLButtonElement | null {
  const buttons = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])]
  return buttons.find((button) => button.textContent?.trim() === 'Try again') ?? null
}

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

    const settingsButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Fence reporting settings"]',
    )
    expect(settingsButton?.textContent).toContain('Settings')
    expect(settingsButton?.getAttribute('aria-haspopup')).toBe('dialog')

    expect(mounted?.host.querySelector('[aria-label="Share"]')).toBeNull()
  })

  it('opens the fence reporting modal in place from the rail settings button', async () => {
    await mountLocation({ mode: 'low' })

    clickRail('Fence reporting settings')
    await flush()
    await flush()

    expect(mounted?.router.currentRoute.value.path).toBe('/devices/1848581/location')
    const group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
    expect(apiMocks.getDeviceFenceAlertMode).toHaveBeenCalledWith(1848581)
    expect(apiMocks.getDeviceTrackMode).not.toHaveBeenCalled()
  })

  it('keeps rail labels inside the button and gives the rail press feedback', async () => {
    await mountLocation()

    const fenceButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Add fence"]',
    )
    const settingsButton = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Fence reporting settings"]',
    )
    for (const control of [fenceButton, settingsButton]) {
      expect(control).not.toBeNull()
      expect(control?.classList.contains('min-w-14')).toBe(true)
      expect(control?.classList.contains('press')).toBe(true)
      expect(control?.classList.contains('transition-transform')).toBe(false)
      expect(control?.classList.contains('motion-reduce:transition-none')).toBe(false)
      const label = control?.querySelector<HTMLElement>('span:last-child')
      expect(label?.classList.contains('min-w-0')).toBe(true)
      expect(label?.classList.contains('truncate')).toBe(true)
    }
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
    expect(pixel?.getY()).toBeCloseTo(-169)
  })

  it('moves the marker on a poll without moving the camera', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
    apiMocks.getDeviceFence.mockResolvedValue(null)
    apiMocks.getDeviceFenceAlertMode.mockResolvedValue('high')
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(RECENT)
    locationSource.current = createFakeLocationSource(FIX)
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

    expect(deviceMarker(fake.calls)?.setPosition).toEqual([[114.07, 22.655]])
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
    const retry = retryActionButton()
    expect(retry).not.toBeNull()
    expect(retry?.disabled).toBe(true)
    expect(retry?.classList.contains('invisible')).toBe(true)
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
    const retry = retryActionButton()
    expect(retry).not.toBeNull()
    expect(retry?.disabled).toBe(true)
    expect(retry?.classList.contains('invisible')).toBe(true)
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

  it('shows the fence warning while alerts are off and opens the settings modal on tap', async () => {
    await mountLocation({ mode: 'off' })

    const warning = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) =>
        button.textContent?.trim() ===
        'Fence alerts are off, so the electronic fence cannot take effect. Tap to change the fence alert frequency.',
    )
    expect(warning).toBeDefined()

    warning?.click()
    await flush()
    await flush()

    const group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
    expect(document.body.textContent).toContain('Off')
    expect(document.body.textContent).toContain('Low-frequency alerts')
  })

  it('shows the fence warning while alerts are on high frequency', async () => {
    await mountLocation({ mode: 'high' })

    expect(mounted?.host.textContent).toContain(
      'This fence is on high-frequency alerts, which drains battery in standby. Tap to change the fence alert frequency.',
    )
  })

  it('shows no fence warning for low and mid frequencies', async () => {
    for (const mode of ['low', 'mid'] as const) {
      await mountLocation({ mode })
      const text = mounted?.host.textContent ?? ''
      expect(text).not.toContain('Fence alerts are off')
      expect(text).not.toContain('This fence is on high-frequency alerts')
      if (mounted) disposePage(mounted)
      mounted = null
    }
  })

  it('lifts the fence warning card above the zoom controls', async () => {
    await mountLocation({ mode: 'off' })
    const warning = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.includes('Fence alerts are off'),
    )
    expect(warning?.parentElement?.classList.contains('bottom-[10.625rem]')).toBe(true)
    expect(warning?.parentElement?.classList.contains('bottom-36')).toBe(false)
  })

  it('focuses the device point above the panel when its panel opens', async () => {
    const fake = await mountLocation()
    fake.calls.zoomCenters.length = 0

    deviceMarker(fake.calls)?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()).not.toBeNull()
    const pixel = offsetFromCentre(fake.calls, [114.061, 22.648])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-169)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('reserves the My location action row with a hidden retry button while tracking', async () => {
    const fake = await mountLocation()
    deviceMarker(fake.calls)?.clickHandlers[0]?.()
    await flush()

    panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[0]?.click()
    await flush()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('My location')
    const actions = panelEl()?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? []
    expect(actions).toHaveLength(1)
    expect(actions[0]?.disabled).toBe(true)
    expect(actions[0]?.classList.contains('invisible')).toBe(true)
    const pixel = offsetFromCentre(fake.calls, [114.05, 22.66])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-169)
  })

  it('opens the fence tab in view state from the fence circle', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ fence })

    fake.calls.circleCalls.at(-1)?.clickHandlers[0]?.()
    await flush()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-hidden')).toBe(false)
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(drawer?.textContent).toContain('Fence name')
    expect(drawer?.textContent).toContain('Home')
    expect(drawer?.textContent).toContain('Fence radius')
    expect(drawer?.textContent).toContain('300 m')
    expect(drawer?.querySelector('input[type="range"]')).toBeNull()
    const tabpanel = drawer?.querySelector<HTMLElement>('[role="tabpanel"]')
    expect(
      [...(tabpanel?.querySelectorAll('button') ?? [])].map((button) => button.textContent?.trim()),
    ).toEqual(['Edit', 'Navigate to them'])
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)
    expect(tabLabels(drawer)).toEqual(['My location', 'Device location', 'Fence location'])
  })

  it('opens the fence tab in view state from the rail fence tool', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    await mountLocation({ fence })

    clickRail('Edit fence')
    await flush()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(drawer?.querySelector('input[type="range"]')).toBeNull()
    expect(drawer?.textContent).toContain('Home')
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)
  })

  it('opens the fence alert settings from the fence tab row and saves a new mode', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    await mountLocation({ fence, mode: 'low' })
    apiMocks.setDeviceFenceAlertMode.mockResolvedValue(undefined)

    clickRail('Edit fence')
    await flush()
    await flush()
    const edit = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.trim() === 'Edit')
    edit?.click()
    await flush()
    await flush()

    const row = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.includes('Fence reporting settings'))
    expect(row?.textContent).toContain('Low-frequency alerts')
    row?.click()
    await flush()
    await flush()

    const group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
    const radios = [...(group?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
    expect(
      radios
        .filter((radio) => radio.getAttribute('aria-checked') === 'true')
        .map((radio) => radio.textContent?.trim()),
    ).toEqual(['Low-frequency alerts'])

    const mid = radios.find((radio) => radio.textContent?.trim() === 'Medium-frequency alerts')
    mid?.click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceFenceAlertMode).toHaveBeenCalledWith(1848581, 'mid')
  })

  it('keeps the fence alert entry reachable from the fence edit state', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    await mountLocation({ fence, mode: 'low' })
    apiMocks.setDeviceFenceAlertMode.mockResolvedValue(undefined)

    clickRail('Edit fence')
    await flush()
    await flush()
    const edit = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.trim() === 'Edit')
    edit?.click()
    await flush()
    await flush()

    expect(panelEl()?.querySelector('input[type="range"]')).not.toBeNull()
    expect(panelEl()?.querySelector('input[maxlength="16"]')).not.toBeNull()
    const row = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.includes('Fence reporting settings'))
    expect(row?.textContent).toContain('Low-frequency alerts')
    row?.click()
    await flush()
    await flush()

    const group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
  })

  it('enters the drawer edit state after the add-fence confirmation', async () => {
    await mountLocation({ fence: null })

    clickRail('Add fence')
    await flush()

    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(drawer?.querySelector('input[type="range"]')).not.toBeNull()
    expect(drawer?.querySelector('input[maxlength="16"]')).not.toBeNull()
    const editingRow = [
      ...(drawer?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.includes('Fence reporting settings'))
    expect(editingRow).toBeDefined()
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)
    expect(tabLabels(drawer)).toEqual(['My location', 'Device location', 'Fence location'])
  })

  it('drops the fence tab after a delete and falls back to the device tab', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    await mountLocation({ fence })
    apiMocks.deleteDeviceFence.mockResolvedValue(undefined)

    clickRail('Edit fence')
    await flush()
    await flush()
    const edit = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.trim() === 'Edit')
    edit?.click()
    await flush()

    const remove = [...(panelEl()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Delete fence',
    )
    remove?.click()
    await flush()
    apiMocks.getDeviceFence.mockResolvedValue(null)
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()
    await flush()

    expect(apiMocks.deleteDeviceFence).toHaveBeenCalledWith(1848581, 7)
    expect(tabLabels(panelEl())).toEqual(['My location', 'Device location'])
    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    expect(panelEl()?.querySelector('input[type="range"]')).toBeNull()
    expect(panelEl()?.querySelector('input[maxlength="16"]')).toBeNull()
  })

  it('opens the My location tab from the viewer dot', async () => {
    const fake = await mountLocation()
    fake.calls.markers.find((marker) => marker.title === 'My location')?.clickHandlers[0]?.()
    await flush()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('My location')
    expect(panel?.textContent).toContain('My live location')
    expect(panel?.textContent).toContain('±15 m')
    expect(panel?.textContent).toContain('114.050000, 22.660000')
  })

  it('keeps the My location tab first without a realtime fix', async () => {
    await mountLocation({ source: createEmptyLocationSource() })

    expect(tabLabels(panelEl())).toEqual(['My location', 'Device location'])
  })

  it('opens the My location drawer with retry while tracking without a fix', async () => {
    const starts: number[] = []
    const trackingSource: RealtimeLocationSource = {
      async permissions() {
        return { granted: true }
      },
      async start() {
        starts.push(0)
        return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
      },
      async get() {
        return { errcode: 0, errmsg: 'ok', data: { coordType: 'gcj02', location: null } }
      },
    }
    await mountLocation({ source: trackingSource })

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('My location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('Getting my location')
    expect(panel?.querySelectorAll('.modal-action')).toHaveLength(1)

    clickAction(panel, 'Try again')
    await flush()
    await flush()

    expect(starts).toHaveLength(2)
  })

  it('offers retry in the My location drawer when permission is denied', async () => {
    const starts: number[] = []
    const deniedSource: RealtimeLocationSource = {
      async permissions() {
        return { granted: false }
      },
      async start() {
        starts.push(0)
        return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' }
      },
      async get() {
        return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' }
      },
    }
    await mountLocation({ source: deniedSource })
    expect(starts).toHaveLength(1)

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('My location')
    expect(panel?.textContent).toContain('Location permission is off')

    const retry = [...(panel?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()
    retry?.click()
    await flush()
    await flush()

    expect(starts).toHaveLength(2)
  })

  it('reports a failed device query instead of the map', async () => {
    await mountLocation({ deviceDataError: true })

    expect(mounted?.host.textContent).toContain('权限受限')
    expect(mounted?.host.textContent).toContain('Try again')
  })
})

describe('location page unified drawer', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('re-expands the fence tab from the rail after the drawer folds', async () => {
    await mountLocation({ fence: STORED })

    clickRail('Edit fence')
    await flush()
    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)

    drawer?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
    expect(
      mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Edit fence"]'),
    ).not.toBeNull()

    clickRail('Edit fence')
    await flush()

    const reopened = panelEl()
    expect(reopened?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(reopened?.getAttribute('aria-label')).toBe('Fence location')
    expect(reopened?.textContent).toContain('Home')
    expect(reopened?.querySelector('input[type="range"]')).toBeNull()
    expect(
      mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Edit fence"]'),
    ).toBeNull()
  })

  it('shows the fence tab in the drawer opened from the My location button', async () => {
    await mountLocation({ fence: STORED })

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('My location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(tabLabels(drawer)).toEqual(['My location', 'Device location', 'Fence location'])
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)
  })
})

describe('location page fence view focus', () => {
  const FENCE: DeviceFence = { id: 7, name: 'weilan', lng: 114.07, lat: 22.65, radius: 250 }

  function fenceTab(): HTMLButtonElement | undefined {
    return [...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
      (tab) => tab.textContent?.trim() === 'Fence location',
    )
  }

  it('draws the named centre marker in the viewer', async () => {
    const fake = await mountLocation({ fence: FENCE })

    const centre = centreMarker(fake.calls)
    expect(centre?.position).toEqual([FENCE.lng, FENCE.lat])
    expect(centre?.bubble).toBe(false)
    expect(markerText(centre)).toBe('weilan')
  })

  it('focuses the stored fence from the fence rail tool', async () => {
    const fake = await mountLocation({ fence: FENCE })

    clickRail('Edit fence')
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('focuses the stored fence from the fence circle', async () => {
    const fake = await mountLocation({ fence: FENCE })

    fake.calls.circleCalls.at(-1)?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('opens and focuses the fence view from the centre marker', async () => {
    const fake = await mountLocation({ fence: FENCE })
    const centre = centreMarker(fake.calls)
    expect(centre?.clickHandlers).toHaveLength(1)

    centre?.clickHandlers[0]?.()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('focuses the stored fence when its tab is selected from another tab', async () => {
    const fake = await mountLocation({ fence: FENCE })
    clickRail('Location')
    await flush()
    await flush()
    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    const zoomsBefore = fake.calls.zoomCenters.length
    fake.calls.bounds.length = 0

    fenceTab()?.click()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(zoomsBefore)
  })

  it('refits the full fence circle after zooming in and selecting the fence tab again', async () => {
    const fake = await mountLocation({ fence: FENCE })
    clickRail('Location')
    await flush()
    await flush()
    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')

    fake.calls.maps.at(-1)?.setZoomAndCenter(19, [FENCE.lng, FENCE.lat])
    fake.calls.bounds.length = 0
    fake.calls.zoomCenters.length = 0

    fenceTab()?.click()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('focuses the stored fence when the drawer re-expands on its tab', async () => {
    const fake = await mountLocation({ fence: FENCE })
    clickRail('Edit fence')
    await flush()
    expectCircleFitted(fake.calls, FENCE)
    panelEl()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
    const boundsBefore = fake.calls.bounds.length

    panelEl()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()

    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(fake.calls.bounds).toHaveLength(boundsBefore + 1)
    expectCircleFitted(fake.calls, FENCE)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('frames the circle when editing starts from the fence view', async () => {
    const fake = await mountLocation({ fence: FENCE })
    clickRail('Edit fence')
    await flush()
    await flush()
    expectCircleFitted(fake.calls, FENCE)
    const boundsBefore = fake.calls.bounds.length
    const edit = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tabpanel"] button') ?? []),
    ].find((button) => button.textContent?.trim() === 'Edit')
    edit?.click()
    await flush()

    expect(panelEl()?.querySelector('input[type="range"]')).not.toBeNull()
    expect(fake.calls.zoomCenters).toHaveLength(0)
    expect(fake.calls.bounds).toHaveLength(boundsBefore + 1)
    expectCircleFitted(fake.calls, FENCE)
  })
})

describe('location page shared view', () => {
  it('opens the main shared point on entry and folds to the Location and Share rail', async () => {
    const fake = await mountLocation({ url: SHARED_URL })

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('Marked location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('1/2')
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Share"]')).toBeNull()

    expect(pinAt(fake.calls, 114.0668, 22.6305)).toBeDefined()
    expect(pinAt(fake.calls, 114.07, 22.635)).toBeDefined()

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    expect(mounted?.host.querySelector('button[aria-label="Location"]')).not.toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Share"]')).not.toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Add fence"]')).toBeNull()
    expect(mounted?.host.querySelector('button[aria-label="Fence reporting settings"]')).toBeNull()
  })

  it('keeps the entry camera on the first shared point when a fence lands after the map', async () => {
    let resolveFence: (fence: DeviceFence | null) => void = () => {}
    const fake = await mountLocation({
      url: SHARED_URL,
      fencePromise: new Promise<DeviceFence | null>((resolve) => {
        resolveFence = resolve
      }),
    })

    expect(fake.calls.zoomCenters.length).toBeGreaterThan(0)
    const fitsAtEntry = fake.calls.fits.length
    const zoomsAtEntry = fake.calls.zoomCenters.length
    const setsAtEntry = fake.calls.setCenters.length

    resolveFence({ id: 1, name: 'Fence', lng: 114.06843, lat: 22.626526, radius: 300 })
    await flush()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.06843, 22.626526])
    expect(fake.calls.fits.length).toBe(fitsAtEntry)
    expect(fake.calls.zoomCenters.length).toBe(zoomsAtEntry)
    expect(fake.calls.setCenters.length).toBe(setsAtEntry)
  })

  it('shows the full date and no counter for a lone shared point', async () => {
    await mountLocation({ url: SINGLE_SHARED_URL })

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('Marked location')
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
    expect(panel?.getAttribute('aria-label')).toBe('Marked location')
    expect(tabLabels(panel)).toEqual(['My location', 'Device location', 'Marked location'])
    expect(panel?.textContent).toContain('1/2')
    expect(panel?.textContent).toContain('Navigate to them')
  })

  it('folds the sheet to its strip when the map is tapped and opens it from the grabber', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    expect(panelEl()).not.toBeNull()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).not.toBeNull()

    fake.calls.zoomCenters.length = 0
    panelEl()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()

    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(mounted?.host.querySelector('button[aria-label="Location"]')).toBeNull()
    const pixel = offsetFromCentre(fake.calls, [114.0668, 22.6305])
    expect(pixel?.getY()).toBeCloseTo(-169)
  })

  it('opens the matching shared point from a pin', async () => {
    const fake = await mountLocation({ url: SHARED_URL })
    pinAt(fake.calls, 114.07, 22.635)?.clickHandlers[0]?.()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('Marked location')
    expect(panel?.textContent).not.toContain('10:00:00')
    expect(panel?.textContent).toContain('2/2')
    expect(panel?.textContent).toContain('Navigate to them')
  })

  it('views the fence in the drawer without editing in the shared view', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ url: SHARED_URL, fence })

    fake.calls.circleCalls.at(-1)?.clickHandlers[0]?.()
    await flush()
    await flush()

    const drawer = panelEl()
    expect(drawer?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawer?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(drawer?.textContent).toContain('300 m')
    const tabpanel = drawer?.querySelector<HTMLElement>('[role="tabpanel"]')
    expect(
      [...(tabpanel?.querySelectorAll('button') ?? [])].map((button) => button.textContent?.trim()),
    ).toEqual(['Navigate to them'])
    expect(drawer?.querySelector('input[type="range"]')).toBeNull()
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)

    pinAt(fake.calls, 114.07, 22.635)?.clickHandlers[0]?.()
    await flush()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Marked location')
    expect(panelEl()?.textContent).not.toContain('Fence radius')
  })

  it('focuses the stored fence from the SOS drawer fence tab', async () => {
    const fence: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }
    const fake = await mountLocation({ url: SHARED_URL, fence })
    const zoomsBefore = fake.calls.zoomCenters.length
    fake.calls.bounds.length = 0

    expect(tabLabels(panelEl())).toEqual([
      'My location',
      'Device location',
      'Fence location',
      'Marked location',
    ])
    const fenceTab = [...panelEl()!.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
      (tab) => tab.textContent?.trim() === 'Fence location',
    )
    fenceTab?.click()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFitted(fake.calls, fence)
    expect(fake.calls.zoomCenters).toHaveLength(zoomsBefore)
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
    expect(pinAt(fake.calls, 114.07, 22.635)?.zIndexes).toEqual([120])
    expect(pinAt(fake.calls, 114.0668, 22.6305)?.zIndexes).toEqual([110])
    const pixel = offsetFromCentre(fake.calls, [114.07, 22.635])
    expect(pixel?.getY()).toBeCloseTo(-169)
  })

  it('shows the entry-supplied address name without a reverse-geocode skeleton', async () => {
    await mountLocation({ url: NAMED_SHARED_URL })

    const panel = panelEl()
    expect(panel?.textContent).toContain('Riverside')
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

    const pixel = offsetFromCentre(fake.calls, [114.05, 22.66])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-169)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('navigates to the panel point with the phone fix as the start', async () => {
    await mountLocation({ url: SHARED_URL })

    clickAction(panelEl(), 'Navigate to them')
    await flush()

    const iframe = mounted?.host.querySelector<HTMLIFrameElement>(
      'iframe[src*="uri.amap.com/navigation"]',
    )
    expect(iframe?.getAttribute('src')).toBe(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&from=114.050000,22.660000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('omits the start point without a phone fix', async () => {
    await mountLocation({ url: SHARED_URL, source: createEmptyLocationSource() })

    clickAction(panelEl(), 'Navigate to them')
    await flush()

    const iframe = mounted?.host.querySelector<HTMLIFrameElement>(
      'iframe[src*="uri.amap.com/navigation"]',
    )
    expect(iframe?.getAttribute('src')).toBe(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('closes the AMap fallback overlay from its header back button', async () => {
    await mountLocation({ url: SHARED_URL })

    clickAction(panelEl(), 'Navigate to them')
    await flush()

    const overlay = mounted?.host.querySelector<HTMLElement>('div.fixed.inset-0.z-50')
    expect(overlay?.querySelector('h1')?.textContent).toContain('Navigate to them')
    overlay?.querySelector<HTMLButtonElement>('button[aria-label="Back"]')?.click()
    await flush()

    expect(mounted?.host.querySelector('iframe[src*="uri.amap.com/navigation"]')).toBeNull()
  })

  it('hides the fence warning in the shared view', async () => {
    await mountLocation({ url: SHARED_URL, mode: 'off' })

    expect(mounted?.host.textContent).not.toContain('Fence alerts are off')
  })

  it('draws the pins although the device data fails', async () => {
    const fake = await mountLocation({ url: SHARED_URL, deviceDataError: true })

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
    expect(pixel?.getY()).toBeCloseTo(-169)
  })
})
