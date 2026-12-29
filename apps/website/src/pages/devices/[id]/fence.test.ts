// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { installJsdomStubs } from '~/test/jsdom'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/bridge/location-bridge'
import { LOCATION_ERR_PERMISSION_DENIED } from '~/bridge/location-bridge'
import { circleBounds, wgs84ToGcj02 } from '~/utils/geo/coords'
import { DRAWER_PEEK } from '~/utils/ui-unit'
import { WeilaApiError } from '~/api/client'
import type { DeviceFence, TrackPoint } from '~/api/device'
import FencePage from './fence.vue'

interface FakeAmapHolder {
  current: { amap: unknown } | null
}

const loadAMapMock = vi.hoisted(() => vi.fn())
const fakeAmapHolder = vi.hoisted((): FakeAmapHolder => ({ current: null }))

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return { useAMap: () => ({ ...useAMap(), loadAMap: loadAMapMock }) }
})

vi.mock('@amap/amap-jsapi-loader', () => ({
  load: async () => fakeAmapHolder.current?.amap,
}))

vi.stubEnv('VITE_AMAP_KEY', 'test-key')
vi.stubEnv('VITE_AMAP_SECURITY_CODE', 'test-code')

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
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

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

const navigateToMock = vi.hoisted(() => vi.fn())

vi.mock('~/bridge/navigation-bridge', () => ({ navigateTo: navigateToMock }))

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

const originalInnerWidth = window.innerWidth

beforeEach(() => {
  window.innerWidth = 375
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  loadAMapMock.mockReset()
  fakeAmapHolder.current = null
  locationSource.current = null
  showToast.mockReset()
  navigateToMock.mockReset()
  navigateFeature.supported = 'unknown'
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  window.innerWidth = originalInnerWidth
})

function meMarkers(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
}

function centreMarkers(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'Fence centre')
}

function markerText(marker: MarkerCall | undefined): string {
  const content = marker?.content
  return content instanceof HTMLElement ? (content.textContent?.trim() ?? '') : ''
}

function expectCircleFit(
  fake: { calls: FakeAmapCalls },
  circle: { lng: number; lat: number; radius: number },
  avoid: number[] = [40, 350, 40, 40],
): void {
  const [west, south, east, north] = circleBounds(circle)
  const fitted = fake.calls.bounds.at(-1)
  expect(fitted?.southWest).toEqual([west, south])
  expect(fitted?.northEast).toEqual([east, north])
  expect(fitted?.avoid).toEqual(avoid)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function drawerButton(tabpanel: HTMLElement | null | undefined, label: string) {
  return [...(tabpanel?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button) => button.textContent?.trim() === label,
  )
}

function drawerRegion(): HTMLElement | null {
  return mounted?.host.querySelector<HTMLElement>('[role="region"]') ?? null
}

function fenceTabpanel(): HTMLElement | null | undefined {
  return drawerRegion()?.querySelector<HTMLElement>('[role="tabpanel"]')
}

async function enterEdit(): Promise<void> {
  const button = [...(fenceTabpanel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (item) => ['Edit', '编辑'].includes(item.textContent?.trim() ?? ''),
  )
  button?.click()
  await flush()
  await flush()
}

function mapContainer(): HTMLElement {
  const el = mounted?.host.querySelector('.relative.z-0 > div')
  if (!(el instanceof HTMLElement)) throw new Error('map container is missing')
  return el
}

function mapPointPixel(
  fake: ReturnType<typeof createFakeAmap>,
  point: { lng: number; lat: number },
) {
  const mapValue = fake.calls.maps.at(-1)
  if (!mapValue) throw new Error('map is missing')
  const pixel = mapValue.lngLatToContainer([point.lng, point.lat])
  return { x: pixel.getX(), y: pixel.getY() }
}

function clickMap(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }),
  )
}

function longPressPick(
  fake: ReturnType<typeof createFakeAmap>,
  point: { lng: number; lat: number },
): void {
  const { x, y } = mapPointPixel(fake, point)
  vi.useFakeTimers()
  try {
    clickMap(mapContainer(), 'mousedown', x, y)
    vi.advanceTimersByTime(600)
    clickMap(window, 'mouseup', x, y)
  } finally {
    vi.useRealTimers()
  }
}

function tapMap(): void {
  clickMap(mapContainer(), 'mousedown', 0, 0)
  clickMap(window, 'mouseup', 0, 0)
}

function tabLabels(): string[] {
  return [...(drawerRegion()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].map(
    (tab) => tab.textContent?.trim() ?? '',
  )
}

function selectTab(label: string): void {
  const tab = [...(drawerRegion()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
    (item) => item.textContent?.trim() === label,
  )
  tab?.click()
}

function tabAddress(): string {
  return fenceTabpanel()?.querySelector('p[aria-live="polite"]')?.textContent?.trim() ?? ''
}

function fillFenceName(name: string): void {
  const input = mounted?.host.querySelector<HTMLInputElement>('input[maxlength="16"]')
  if (!input) throw new Error('name input is missing')
  input.value = name
  input.dispatchEvent(new Event('input'))
}

async function mountFence(
  options: {
    fix?: TrackPoint | null
    answer?: Promise<TrackPoint | null>
    realtimeError?: boolean
    fallbackFix?: TrackPoint | null
    locale?: string
    fence?: DeviceFence | null
    geocoder?: Parameters<typeof createFakeAmap>[1]
    source?: RealtimeLocationSource
    url?: string
  } = {},
) {
  const fake = createFakeAmap(true, options.geocoder ?? null)
  fakeAmapHolder.current = fake
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceFence.mockResolvedValue(options.fence ?? null)
  apiMocks.getDeviceFenceAlertMode.mockResolvedValue('high')
  if (options.realtimeError) {
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('404'))
  } else {
    apiMocks.getDeviceRealtimeLocation.mockReturnValue(
      options.answer ?? Promise.resolve(options.fix ?? null),
    )
  }
  apiMocks.getRecentTrackPoint.mockResolvedValue(options.fallbackFix ?? null)
  locationSource.current = options.source ?? createFakeLocationSource(FIX)
  mounted = await mountPage(FencePage, {
    path: '/devices/:id/fence',
    url: options.url ?? '/devices/1848581/fence',
    locale: options.locale,
  })
  await flush()
  await flush()
  return fake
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

describe('fence editor location wiring', () => {
  it('draws the phone fix as a bubbled me marker in the editor mode', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX })
    await enterEdit()

    const markers = meMarkers(fake.calls)
    expect(markers.at(-1)?.position).toEqual([114.061, 22.648])
    expect(markers.at(-1)?.bubble).toBe(true)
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

  it('opens the stored fence in view state on the fence location tab on entry', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    const panel = drawerRegion()
    expect(panel?.getAttribute('aria-label')).toBe('Fence location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('114.06100, 22.64800')
    expect([...(panel?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent)).toEqual([
      'Fence name',
      'Coordinates',
      'Fence radius',
      'Coordinate system',
    ])
    expect([...(panel?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent)).toEqual([
      'Home',
      '114.061000, 22.648000',
      '300 m',
      'GCJ-02',
    ])
    expect(panel?.querySelector('input[maxlength="16"]')).toBeNull()
    expect(panel?.querySelector('input[type="range"]')).toBeNull()
    const tabpanel = fenceTabpanel()
    expect(
      [...(tabpanel?.querySelectorAll('button') ?? [])].map((button) => button.textContent?.trim()),
    ).toEqual(['Edit', 'Navigate to them'])
    expect(drawerButton(tabpanel, 'Save')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Delete fence')).toBeUndefined()
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
  })

  it('hides the track settings rail tool and opens the alert modal from the edit state', async () => {
    await mountFence({
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    drawerRegion()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(mounted?.host.querySelector('button[aria-label="Fence reporting settings"]')).toBeNull()

    await enterEdit()

    const row = [...(fenceTabpanel()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.includes('Fence reporting settings'),
    )
    expect(row?.textContent).toContain('High-frequency alerts (battery drain)')
    row?.click()
    await flush()
    await flush()

    const group = [...document.body.querySelectorAll<HTMLElement>('[role="radiogroup"]')].find(
      (element) => element.getAttribute('aria-label') === 'Fence reporting settings',
    )
    expect(group).toBeDefined()
    expect(apiMocks.getDeviceFenceAlertMode).toHaveBeenCalledWith(1848581)
    expect(apiMocks.getDeviceTrackMode).not.toHaveBeenCalled()
  })

  it('switches the drawer between the fence and my location tabs', async () => {
    await mountFence({ source: createEmptyLocationSource() })

    const panel = () => drawerRegion()
    expect(panel()?.getAttribute('aria-label')).toBe('Fence location')
    expect(panel()?.querySelector('input[maxlength="16"]')).not.toBeNull()

    const meTab = [...(panel()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
      (tab) => tab.textContent?.trim() === 'My location',
    )
    meTab?.click()
    await flush()
    await flush()

    expect(panel()?.getAttribute('aria-label')).toBe('My location')
    expect(panel()?.textContent).toContain('Getting my location')
    expect(panel()?.querySelector('input[maxlength="16"]')).toBeNull()

    const fenceTab = [...(panel()?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
      (tab) => tab.textContent?.trim() === 'Fence location',
    )
    fenceTab?.click()
    await flush()
    await flush()

    expect(panel()?.getAttribute('aria-label')).toBe('Fence location')
    expect(panel()?.querySelector('input[maxlength="16"]')).not.toBeNull()
  })

  it('opens the my-location subject sheet from the map button without a fix', async () => {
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
    await mountFence({ source: trackingSource })

    drawerRegion()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(true)

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const subject = drawerRegion()
    expect(subject?.getAttribute('aria-label')).toBe('My location')
    expect(subject?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(subject?.textContent).toContain('Getting my location')
    expect(subject?.querySelectorAll('.modal-action')).toHaveLength(1)
    expect(mounted?.host.querySelectorAll('[role="region"]')).toHaveLength(1)

    const retry = [...(subject?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()
    retry?.click()
    await flush()
    await flush()

    expect(starts).toHaveLength(2)
  })

  it('offers retry in the my-location subject sheet when permission is denied', async () => {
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
    await mountFence({ source: deniedSource })
    expect(starts).toHaveLength(1)

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const subject = drawerRegion()
    expect(subject?.getAttribute('aria-label')).toBe('My location')
    expect(subject?.textContent).toContain('Location permission is off')

    const retry = [...(subject?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()
    retry?.click()
    await flush()
    await flush()

    expect(starts).toHaveLength(2)
  })

  it('shows the reverse-geocoded address seeded from the realtime fix', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
      geocoder: [{ status: 'complete', address: '广东省深圳市龙岗区坂田街道神舟天运大厦' }],
    })

    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
    await vi.waitFor(
      () => {
        expect(mounted?.host.textContent).toContain('神舟天运大厦')
      },
      { timeout: 3000 },
    )
  })

  it('shows the five-decimal coordinates seeded from the realtime fix when no address resolves', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })
    await flush()

    expect(mounted?.host.textContent).toContain('114.06100, 22.64800')
  })

  it('recovers the centre address after a transient reverse-geocode failure', async () => {
    await mountFence({
      locale: 'zh-CN',
      fence: { id: 7, name: '家', lng: 114.06843, lat: 22.626526, radius: 300 },
      geocoder: [
        { status: 'error' },
        { status: 'complete', address: '广东省深圳市龙岗区坂田街道绿怡居德润荣君府' },
      ],
    })

    await vi.waitFor(
      () => {
        expect(mounted?.host.textContent).toContain('绿怡居德润荣君府')
      },
      { timeout: 3000 },
    )
  })

  it('converts a WGS-84 fix before seeding', async () => {
    const fake = await mountFence({ fix: { ...DEVICE_FIX, coordType: 1 } })
    const converted = wgs84ToGcj02(DEVICE_FIX.lng, DEVICE_FIX.lat)

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([converted.lng, converted.lat])
  })

  it('seeds from the day last track point when the realtime route fails', async () => {
    const fake = await mountFence({ realtimeError: true, fallbackFix: DEVICE_FIX })
    await flush()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
  })

  it('seeds from a late fallback fix after the realtime error settles first', async () => {
    let rejectRealtime!: (error: Error) => void
    const realtime = new Promise<TrackPoint | null>((_resolve, reject) => {
      rejectRealtime = reject
    })
    const fallback = deferred<TrackPoint | null>()
    const fake = await mountFence({ answer: realtime })
    apiMocks.getRecentTrackPoint.mockReset()
    apiMocks.getRecentTrackPoint.mockReturnValue(fallback.promise)

    rejectRealtime(new Error('404'))
    await flush()
    await flush()
    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)

    fallback.resolve(DEVICE_FIX)
    await flush()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
  })

  it('shows the long-press hint while pressing the map without setting a pending centre', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, locale: 'zh-CN' })
    await enterEdit()
    const point = { lng: 114.07, lat: 22.65 }
    const { x, y } = mapPointPixel(fake, point)
    const fitsBefore = fake.calls.fits.length

    vi.useFakeTimers()
    try {
      clickMap(mapContainer(), 'mousedown', x, y)
      await nextTick()

      expect(mounted?.host.textContent).toContain('长按设置围栏')
      expect(drawerButton(fenceTabpanel(), '取消')).toBeUndefined()
      expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
      expect(fake.calls.fits).toHaveLength(fitsBefore)

      vi.advanceTimersByTime(120)
      clickMap(window, 'mouseup', x, y)
      await nextTick()
      expect(mounted?.host.textContent).not.toContain('长按设置围栏')
    } finally {
      vi.useRealTimers()
    }
  })

  it('sets a pending centre from a map long press with cancel and save in the drawer', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })
    await enterEdit()
    const boundsBefore = fake.calls.bounds.length
    const centresBefore = fake.calls.setCenters.length

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    expect(document.body.textContent).not.toContain('Set the fence here?')
    expect(document.body.querySelector('.z-120')).toBeNull()
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    expect(fake.calls.bounds).toHaveLength(boundsBefore + 1)
    expectCircleFit(fake, { lng: 114.07, lat: 22.65, radius: 300 })
    expect(fake.calls.setCenters).toHaveLength(centresBefore)

    const tabpanel = fenceTabpanel()
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    const save = drawerButton(tabpanel, 'Save')
    expect(save).toBeDefined()
    expect(save?.disabled).toBe(false)
  })

  it('discards the pending centre from the drawer and refits the confirmed centre', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })
    await enterEdit()

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])

    const boundsBefore = fake.calls.bounds.length
    const tabpanel = fenceTabpanel()
    drawerButton(tabpanel, 'Cancel')?.click()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
    expect(fake.calls.bounds).toHaveLength(boundsBefore + 1)
    expectCircleFit(fake, { lng: 114.061, lat: 22.648, radius: 300 })
    expect(drawerButton(tabpanel, 'Cancel')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Save')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Edit')).toBeDefined()
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
  })

  it('saves the pending pick straight from the drawer', async () => {
    const fake = await mountFence()
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    fillFenceName('Home')
    await flush()
    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceFence).toHaveBeenCalledWith(1848581, {
      lat: 22.65,
      lng: 114.07,
      radius: 300,
      name: 'Home',
    })
    expect(mounted?.router.currentRoute.value.path).toBe('/devices/1848581/fence')
  })

  it('never lets a late fix overwrite a saved pick', async () => {
    const answer = deferred<TrackPoint | null>()
    const fake = await mountFence({ answer: answer.promise })
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    fillFenceName('Home')
    await flush()
    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()
    await flush()
    expect(apiMocks.setDeviceFence).toHaveBeenCalledTimes(1)

    answer.resolve(DEVICE_FIX)
    await flush()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    expect(document.body.textContent).not.toContain('Set the fence here?')
  })
})

describe('fence editor fit band', () => {
  function recordResizeObservers() {
    installJsdomStubs()
    const records: { trigger(): void; elements: Element[] }[] = []
    class RecordingResizeObserver implements ResizeObserver {
      record: { trigger(): void; elements: Element[] }
      constructor(callback: ResizeObserverCallback) {
        this.record = { trigger: () => callback([], this), elements: [] }
        records.push(this.record)
      }
      observe(element: Element): void {
        this.record.elements.push(element)
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    const original = window.ResizeObserver
    vi.stubGlobal('ResizeObserver', RecordingResizeObserver)
    window.ResizeObserver = RecordingResizeObserver
    return {
      records,
      restore() {
        vi.unstubAllGlobals()
        window.ResizeObserver = original
      },
    }
  }

  async function withMeasuredDrawer(
    height: number,
    run: (result: { fake: FakeAmapCalls; panel: HTMLElement }) => void | Promise<void>,
  ) {
    const recorder = recordResizeObservers()
    let rect: { mockRestore(): void } | null = null
    try {
      const { calls } = await mountFence({
        fix: DEVICE_FIX,
        fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
      })
      const panel = drawerRegion()
      if (!panel) throw new Error('panel is missing')
      const record = recorder.records.find((item) => item.elements.includes(panel))
      if (!record) throw new Error('drawer observer is missing')
      // SAFETY: the drawer measurement reads only height from the returned rect.
      rect = vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ height } as DOMRect)
      record.trigger()
      await flush()
      await flush()
      await enterEdit()
      await run({ fake: calls, panel })
    } finally {
      rect?.mockRestore()
      recorder.restore()
    }
  }

  it('fits the picker with the measured drawer height', async () => {
    await withMeasuredDrawer(433, ({ fake }) => {
      expectCircleFit(
        { calls: fake },
        { lng: 114.061, lat: 22.648, radius: 300 },
        [40, 445, 40, 40],
      )
    })
  })

  it('refits the picker to the peek band when the drawer folds', async () => {
    await withMeasuredDrawer(433, async ({ fake, panel }) => {
      panel.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
      await flush()
      await flush()

      expectCircleFit({ calls: fake }, { lng: 114.061, lat: 22.648, radius: 300 }, [
        40,
        DRAWER_PEEK + 12,
        40,
        40,
      ])
    })
  })
})

describe('fence drawer radius control', () => {
  it('keeps the radius slider and step buttons inside the fence tab panel', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    await enterEdit()
    const panel = drawerRegion()
    const tabpanel = panel?.querySelector<HTMLElement>('[role="tabpanel"]')
    expect(tabpanel).not.toBeNull()
    const slider = tabpanel?.querySelector<HTMLInputElement>('input[type="range"]')
    const minus = tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="-50"]')
    const plus = tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')
    expect(slider?.getAttribute('aria-label')).toBe('Fence radius')
    expect(slider?.value).toBe('300')
    expect(minus).not.toBeNull()
    expect(plus).not.toBeNull()
    expect(panel?.contains(slider ?? null)).toBe(true)
    expect(panel?.contains(minus ?? null)).toBe(true)
    expect(panel?.contains(plus ?? null)).toBe(true)
    expect(mounted?.host.querySelectorAll('section')).toHaveLength(1)
  })

  it('steps the radius from the drawer controls and updates the fence row', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    await enterEdit()
    const panel = drawerRegion()
    const tabpanel = panel?.querySelector<HTMLElement>('[role="tabpanel"]')
    const rowValue = () => tabpanel?.querySelector('dd')?.textContent?.trim()
    const slider = () => tabpanel?.querySelector<HTMLInputElement>('input[type="range"]')

    expect(rowValue()).toBe('300 m')

    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()

    expect(rowValue()).toBe('350 m')
    expect(slider()?.value).toBe('350')
    expect(fake.calls.circleCalls.at(-1)?.options.radius).toBe(350)

    const minus = tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="-50"]')
    minus?.click()
    minus?.click()
    await flush()

    expect(rowValue()).toBe('250 m')
    expect(slider()?.value).toBe('250')
    expect(fake.calls.circleCalls.at(-1)?.options.radius).toBe(250)
  })
})

describe('fence editor old location tab', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('shows the stored fence location and radius on the old tab once a new centre is pending', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
      fence: STORED,
      geocoder: [{ status: 'complete', address: '广东省深圳市龙岗区坂田街道神舟天运大厦' }],
    })

    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    await vi.waitFor(
      () => {
        expect(mounted?.host.textContent).toContain('神舟天运大厦')
      },
      { timeout: 3000 },
    )

    const tabpanel = fenceTabpanel()
    await enterEdit()
    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    expect(tabpanel?.querySelector('dd')?.textContent?.trim()).toBe('350 m')

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    expect(tabLabels()).toEqual([
      'My location',
      'Device location',
      'Fence location',
      'Fence location (old)',
    ])

    selectTab('Fence location (old)')
    await flush()
    await flush()

    const panel = drawerRegion()
    expect(panel?.getAttribute('aria-label')).toBe('Fence location (old)')
    expect(tabAddress()).toBe('广东省深圳市龙岗区坂田街道神舟天运大厦')
    expect(
      [...(tabpanel?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent?.trim()),
    ).toEqual(['Fence name', 'Coordinates', 'Fence radius', 'Coordinate system'])
    expect(
      [...(tabpanel?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent?.trim()),
    ).toEqual(['Home', '114.061000, 22.648000', '300 m', 'GCJ-02'])
    expect(tabpanel?.querySelector('input[maxlength="16"]')).toBeNull()
    expect(tabpanel?.querySelector('input[type="range"]')).toBeNull()
    expect(drawerButton(tabpanel, 'Save')).toBeUndefined()
  })

  it('never shows the old location tab when the device has no stored fence', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX })
    await enterEdit()

    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    expect(mounted?.host.textContent).not.toContain('Fence location (old)')
  })

  it('falls back to five-decimal coordinates on the old tab while the address lookup fails', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    selectTab('Fence location (old)')
    await flush()
    await flush()

    expect(tabAddress()).toBe('114.06100, 22.64800')
  })

  function oldCircle(fake: ReturnType<typeof createFakeAmap>) {
    return fake.calls.circleCalls.filter((call) => call.options.strokeColor === '#6b6b6c').at(-1)
  }

  function oldPin(fake: ReturnType<typeof createFakeAmap>): MarkerCall | undefined {
    return fake.calls.markers.find(
      (marker) =>
        marker.title === '' &&
        marker.position[0] === STORED.lng &&
        marker.position[1] === STORED.lat,
    )
  }

  it('fits the old fence circle when the old tab is selected', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    const boundsBefore = fake.calls.bounds.length

    selectTab('Fence location (old)')
    await flush()

    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, STORED)
  })

  it('keeps the preview circle and dashed line while the old tab is active', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    selectTab('Fence location (old)')
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
    expect(fake.calls.polylines).toBeGreaterThanOrEqual(1)
    const lastCircle = fake.calls.circleCalls.at(-1)
    expect(lastCircle?.options.center).toEqual([114.07, 22.65])
    expect(lastCircle?.options.strokeColor).toBe('#00FF00')
    expect(oldCircle(fake)?.options.center).toEqual([STORED.lng, STORED.lat])
  })

  it('opens the old tab and fits the old fence when the old circle is tapped without touching the pending pick', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    const circle = oldCircle(fake)
    expect(circle?.clickHandlers).toHaveLength(1)

    tapMap()
    const boundsBefore = fake.calls.bounds.length
    circle?.clickHandlers[0]?.()
    await flush()
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, STORED)
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    expect(fake.calls.polylines).toBeGreaterThanOrEqual(1)
    expect(drawerButton(fenceTabpanel(), 'Save')).toBeUndefined()
  })

  it('opens the old tab from the dimmed old pin as well', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    tapMap()
    oldPin(fake)?.clickHandlers[0]?.()
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
    expectCircleFit(fake, STORED)
  })

  it('makes the old fence circle and dimmed pin tappable without bubbling to the map', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    const circle = oldCircle(fake)
    expect(circle?.options.bubble).toBe(false)
    expect(circle?.clickHandlers).toHaveLength(1)
    const pin = oldPin(fake)
    expect(pin?.bubble).toBe(false)
    expect(pin?.clickHandlers).toHaveLength(1)
  })

  it('keeps a long press inside the old circle as a pick and ignores the follow-up old-fence tap', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    oldCircle(fake)?.clickHandlers[0]?.()
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])

    tapMap()
    oldCircle(fake)?.clickHandlers[0]?.()
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
  })

  it('fits the preview circle when the fence tab is selected while editing', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    selectTab('Fence location (old)')
    await flush()
    const boundsBefore = fake.calls.bounds.length

    selectTab('Fence location')
    await flush()

    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, { lng: 114.07, lat: 22.65, radius: 300 })
  })

  it('refits the old fence circle after zooming in and re-selecting the old tab', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    selectTab('Fence location (old)')
    await flush()

    fake.calls.maps.at(-1)?.setZoomAndCenter(19, [STORED.lng, STORED.lat])
    fake.calls.bounds.length = 0
    fake.calls.zoomCenters.length = 0
    selectTab('Fence location')
    await flush()
    fake.calls.bounds.length = 0
    selectTab('Fence location (old)')
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
    expect(fake.calls.bounds).toHaveLength(1)
    expectCircleFit(fake, STORED)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('fits the old fence again when the drawer re-expands on the old tab', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    selectTab('Fence location (old)')
    await flush()
    drawerRegion()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(true)
    const boundsBefore = fake.calls.bounds.length

    drawerRegion()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()

    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, STORED)
  })
})

describe('fence location view and edit loop', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('enters the editor from Edit and returns to the stored fence view on Cancel', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    const tabpanel = fenceTabpanel()

    drawerButton(tabpanel, 'Edit')?.click()
    await flush()

    const slider = () => tabpanel?.querySelector<HTMLInputElement>('input[type="range"]')
    const input = () => tabpanel?.querySelector<HTMLInputElement>('input[maxlength="16"]')
    expect(slider()?.value).toBe('300')
    expect(input()?.value).toBe('Home')
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
    expect(drawerButton(tabpanel, 'Delete fence')).toBeDefined()
    expect(drawerButton(tabpanel, 'Navigate to them')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Edit')).toBeUndefined()

    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    fillFenceName('Garden')
    await flush()
    expect(tabpanel?.querySelector('dd')?.textContent?.trim()).toBe('350 m')
    expect(input()?.value).toBe('Garden')

    const boundsBefore = fake.calls.bounds.length
    const zoomsBefore = fake.calls.zoomCenters.length
    drawerButton(tabpanel, 'Cancel')?.click()
    await flush()

    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, STORED)
    expect(fake.calls.zoomCenters).toHaveLength(zoomsBefore)
    expect(fake.calls.circleCalls.at(-1)?.options.radius).toBe(300)
    expect(slider()).toBeNull()
    expect(input()).toBeNull()
    expect(drawerButton(tabpanel, 'Cancel')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Save')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Delete fence')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Navigate to them')).toBeDefined()
    expect(drawerButton(tabpanel, 'Edit')).toBeDefined()
    expect(tabpanel?.querySelector('dd')?.textContent?.trim()).toBe('Home')

    drawerButton(tabpanel, 'Edit')?.click()
    await flush()
    expect(slider()?.value).toBe('300')
    expect(input()?.value).toBe('Home')
  })

  it('offers the old location tab only while a new centre is pending and clears it on Cancel', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    const tabpanel = fenceTabpanel()
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])

    drawerButton(tabpanel, 'Edit')?.click()
    await flush()
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    expect(tabLabels()).toEqual([
      'My location',
      'Device location',
      'Fence location',
      'Fence location (old)',
    ])
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()

    selectTab('Fence location (old)')
    await flush()
    await flush()
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location (old)')
    expect(tabAddress()).toBe('114.06100, 22.64800')

    selectTab('Fence location')
    await flush()
    await flush()
    const boundsBefore = fake.calls.bounds.length
    drawerButton(fenceTabpanel(), 'Cancel')?.click()
    await flush()

    expect(fake.calls.bounds).toHaveLength(boundsBefore + 1)
    expectCircleFit(fake, STORED)
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawerButton(fenceTabpanel(), 'Edit')).toBeDefined()
    expect(fenceTabpanel()?.querySelector('input[type="range"]')).toBeNull()
    expect(fenceTabpanel()?.querySelector('input[maxlength="16"]')).toBeNull()
  })

  it('starts a device without a stored fence in the edit state', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX })
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    const tabpanel = fenceTabpanel()
    expect(tabpanel?.querySelector('input[type="range"]')).not.toBeNull()
    expect(tabpanel?.querySelector('input[maxlength="16"]')).not.toBeNull()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
    expect(drawerButton(tabpanel, 'Delete fence')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Edit')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Cancel')).toBeUndefined()
    expectCircleFit(fake, { lng: 114.061, lat: 22.648, radius: 300 })
    expect(fake.calls.zoomCenters).toHaveLength(0)

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
    expect(mounted?.host.textContent).not.toContain('Fence location (old)')
  })

  it('leaves the SOS shared view in charge when the fence route carries markers', async () => {
    await mountFence({
      fence: STORED,
      url: '/devices/1848581/fence?markers=114.0668,22.6305&time=1791954485000&coord=gcj02',
    })
    await flush()
    await flush()

    const panel = drawerRegion()
    expect(panel?.getAttribute('aria-label')).toBe('Marked location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(tabLabels()).toEqual(['My location', 'Fence location', 'Marked location'])
  })

  it('toggles edit and view on the same map instance', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    const mapsAtEntry = fake.calls.maps.length
    const tabpanel = fenceTabpanel()

    drawerButton(tabpanel, 'Edit')?.click()
    await flush()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
    drawerButton(tabpanel, 'Cancel')?.click()
    await flush()
    drawerButton(tabpanel, 'Edit')?.click()
    await flush()

    expect(mapsAtEntry).toBeGreaterThan(0)
    expect(fake.calls.maps).toHaveLength(mapsAtEntry)
    expect(fake.calls.destroys).toBe(0)
  })

  it('asks for confirmation before deleting the stored fence from the drawer', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    apiMocks.deleteDeviceFence.mockResolvedValue(undefined)
    await enterEdit()

    drawerButton(fenceTabpanel(), 'Delete fence')?.click()
    await flush()

    expect(
      [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].some(
        (button) => button.textContent?.trim() === 'Confirm',
      ),
    ).toBe(true)

    apiMocks.getDeviceFence.mockResolvedValue(null)
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()
    await flush()

    expect(apiMocks.deleteDeviceFence).toHaveBeenCalledWith(1848581, 7)
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')
    expect(tabLabels()).toEqual(['My location', 'Device location'])
    expect(drawerButton(fenceTabpanel(), 'Delete fence')).toBeUndefined()
    expect(drawerButton(fenceTabpanel(), 'Save')).toBeUndefined()
  })

  it('clears the circle and the draft at once when the delete confirms', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    apiMocks.deleteDeviceFence.mockResolvedValue(undefined)
    await enterEdit()
    fillFenceName('Garden')
    await flush()
    const greenCircles = () =>
      fake.calls.circleCalls.filter((call) => call.options.strokeColor === '#00FF00')
    const greenBefore = greenCircles().length

    apiMocks.getDeviceFence.mockReturnValue(new Promise(() => {}))
    drawerButton(fenceTabpanel(), 'Delete fence')?.click()
    await flush()
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()

    expect(apiMocks.deleteDeviceFence).toHaveBeenCalledWith(1848581, 7)
    expect(greenCircles()).toHaveLength(greenBefore)
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')
    expect(tabLabels()).toEqual(['My location', 'Device location'])
    expect(drawerRegion()?.querySelector('input[maxlength="16"]')).toBeNull()
    expect(drawerRegion()?.querySelector('input[type="range"]')).toBeNull()
  })

  it('keeps the fence tab hidden after the post-delete refetch and restarts the add flow', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    apiMocks.deleteDeviceFence.mockResolvedValue(undefined)
    await enterEdit()

    apiMocks.getDeviceFence.mockResolvedValue(null)
    drawerButton(fenceTabpanel(), 'Delete fence')?.click()
    await flush()
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()
    await flush()

    expect(tabLabels()).toEqual(['My location', 'Device location'])
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')
    expect(drawerButton(fenceTabpanel(), 'Save')).toBeUndefined()
    expect(drawerButton(fenceTabpanel(), 'Delete fence')).toBeUndefined()

    drawerRegion()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="Add fence"]')?.click()
    await flush()
    const addConfirm = [
      ...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? []),
    ].find((button) => button.textContent?.trim() === 'Confirm')
    addConfirm?.click()
    await flush()
    await flush()

    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location')
    expect(drawerButton(fenceTabpanel(), 'Save')).toBeDefined()
    expect(drawerButton(fenceTabpanel(), 'Delete fence')).toBeUndefined()
  })

  it('maps a generic removal failure to the network message in the confirmation modal', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    apiMocks.deleteDeviceFence.mockRejectedValueOnce(new Error('delete failed'))
    await enterEdit()

    drawerButton(fenceTabpanel(), 'Delete fence')?.click()
    await flush()
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()

    expect(document.body.textContent).toContain(
      'Could not reach the server. Check your connection and try again.',
    )
    expect(document.body.textContent).not.toContain('delete failed')
  })

  it('shows the API message when removing the fence fails with a WeilaApiError', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    apiMocks.deleteDeviceFence.mockRejectedValueOnce(new WeilaApiError(5, 'err', '围栏不存在'))
    await enterEdit()

    drawerButton(fenceTabpanel(), 'Delete fence')?.click()
    await flush()
    const confirm = [...(document.body.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (button) => button.textContent?.trim() === 'Confirm',
    )
    confirm?.click()
    await flush()
    await flush()

    expect(document.body.textContent).toContain('围栏不存在')
  })
})

describe('fence view focus', () => {
  const STORED: DeviceFence = { id: 7, name: 'weilan', lng: 114.07, lat: 22.65, radius: 250 }

  function expectStoredFenceFitted(fake: ReturnType<typeof createFakeAmap>): void {
    expectCircleFit(fake, STORED)
  }

  it('focuses the stored fence and labels its centre marker on entry', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })

    expectStoredFenceFitted(fake)
    expect(fake.calls.zoomCenters).toHaveLength(0)
    const centre = centreMarkers(fake.calls).at(-1)
    expect(centre?.position).toEqual([STORED.lng, STORED.lat])
    expect(centre?.bubble).toBe(false)
    expect(centre?.clickHandlers).toHaveLength(1)
    expect(markerText(centre)).toBe('weilan')
  })

  it('refocuses the stored fence when its circle is tapped from the viewer', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    fake.calls.maps.at(-1)?.setCenter([114.061, 22.648])
    fake.calls.bounds.length = 0
    fake.calls.zoomCenters.length = 0

    fake.calls.circleCalls.at(-1)?.clickHandlers[0]?.()
    await flush()

    expect(fake.calls.bounds).toHaveLength(1)
    expectStoredFenceFitted(fake)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('keeps the viewer focus out of the editor and frames the circle while editing', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    expectStoredFenceFitted(fake)
    const boundsBefore = fake.calls.bounds.length

    await enterEdit()

    expect(fake.calls.zoomCenters).toHaveLength(0)
    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectStoredFenceFitted(fake)
  })

  it('keeps the stored fence centre marker while editing', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()

    const centre = centreMarkers(fake.calls).at(-1)
    expect(centre?.position).toEqual([STORED.lng, STORED.lat])
    expect(centre?.bubble).toBe(true)
    expect(centre?.clickHandlers).toHaveLength(0)
    expect(markerText(centre)).toBe('weilan')
  })
})

describe('fence tab press feedback', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('gives the bare fence buttons press feedback', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    const tabpanel = fenceTabpanel()
    const edit = drawerButton(tabpanel, 'Edit')
    expect(edit?.classList.contains('press')).toBe(true)

    await enterEdit()
    const buttons = [
      tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="-50"]'),
      tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]'),
      drawerButton(tabpanel, 'Cancel'),
      drawerButton(tabpanel, 'Save'),
    ]
    for (const button of buttons) {
      expect(button).not.toBeNull()
      expect(button?.classList.contains('press')).toBe(true)
      expect(button?.classList.contains('transition-transform')).toBe(false)
      expect(button?.classList.contains('motion-reduce:transition-none')).toBe(false)
    }
  })
})

describe('fence location navigation', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.07, lat: 22.65, radius: 300 }

  it('opens the AMap navigation URL to the stored fence from the phone fix', async () => {
    navigateFeature.supported = false
    await mountFence({ fix: DEVICE_FIX, fence: STORED })

    drawerButton(fenceTabpanel(), 'Navigate to them')?.click()
    await flush()

    const iframe = mounted?.host.querySelector<HTMLIFrameElement>(
      'iframe[src*="uri.amap.com/navigation"]',
    )
    expect(iframe?.getAttribute('src')).toBe(
      'https://uri.amap.com/navigation?to=114.070000,22.650000&from=114.061000,22.648000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('omits the start point without a phone fix', async () => {
    navigateFeature.supported = false
    await mountFence({ fix: DEVICE_FIX, fence: STORED, source: createEmptyLocationSource() })

    drawerButton(fenceTabpanel(), 'Navigate to them')?.click()
    await flush()

    const iframe = mounted?.host.querySelector<HTMLIFrameElement>(
      'iframe[src*="uri.amap.com/navigation"]',
    )
    expect(iframe?.getAttribute('src')).toBe(
      'https://uri.amap.com/navigation?to=114.070000,22.650000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('closes the AMap fallback overlay from its header back button', async () => {
    navigateFeature.supported = false
    await mountFence({ fix: DEVICE_FIX, fence: STORED })

    drawerButton(fenceTabpanel(), 'Navigate to them')?.click()
    await flush()

    const overlay = mounted?.host.querySelector<HTMLElement>('div.fixed.inset-0.z-50')
    expect(overlay?.querySelector('h1')?.textContent).toContain('Navigate to them')
    overlay?.querySelector<HTMLButtonElement>('button[aria-label="Back"]')?.click()
    await flush()

    expect(mounted?.host.querySelector('iframe[src*="uri.amap.com/navigation"]')).toBeNull()
  })

  it('hands the stored fence to the native navigate bridge when supported', async () => {
    navigateFeature.supported = true
    navigateToMock.mockResolvedValue({ ok: true })
    await mountFence({ fix: DEVICE_FIX, fence: STORED })

    drawerButton(fenceTabpanel(), 'Navigate to them')?.click()
    await flush()

    expect(navigateToMock).toHaveBeenCalledWith({
      longitude: 114.07,
      latitude: 22.65,
      coordType: 'gcj02',
      name: 'Home',
      address: '114.07000, 22.65000',
    })
    expect(mounted?.host.querySelector('iframe[src*="uri.amap.com/navigation"]')).toBeNull()
  })
})

describe('fence form errors', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  function saveButton(): HTMLButtonElement {
    const button = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (item) => item.textContent?.trim() === '保存',
    )
    if (!button) throw new Error('save button is missing')
    return button
  }

  it('maps a generic save failure to the network message instead of the raw error', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED, locale: 'zh-CN' })
    await enterEdit()
    fenceTabpanel()?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    apiMocks.setDeviceFence.mockRejectedValueOnce(new Error('save failed'))

    saveButton().click()
    await flush()
    await flush()

    const alert = mounted?.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(alert?.textContent).not.toContain('save failed')
  })

  it('shows the API message when a save fails with a WeilaApiError', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED, locale: 'zh-CN' })
    await enterEdit()
    fenceTabpanel()?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    apiMocks.setDeviceFence.mockRejectedValueOnce(new WeilaApiError(5, 'err', '围栏已存在'))

    saveButton().click()
    await flush()
    await flush()

    expect(mounted?.host.querySelector('[role="alert"]')?.textContent).toContain('围栏已存在')
  })

  it('shows one alert line when a name error and a submit error overlap', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED, locale: 'zh-CN' })
    await enterEdit()
    fenceTabpanel()?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    apiMocks.setDeviceFence.mockRejectedValueOnce(new Error('save failed'))

    saveButton().click()
    await flush()
    await flush()
    expect(mounted?.host.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(mounted?.host.querySelector('[role="alert"]')?.textContent).toContain(
      '无法连接服务器，请检查网络后重试。',
    )

    fillFenceName('')
    await flush()
    const alerts = mounted?.host.querySelectorAll('[role="alert"]') ?? []
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.textContent).toContain('请输入围栏名称')

    fillFenceName('Home')
    await flush()
    expect(mounted?.host.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(mounted?.host.querySelector('[role="alert"]')?.textContent).toContain(
      '无法连接服务器，请检查网络后重试。',
    )
  })

  it('renders the name-required alert inline and never toasts', async () => {
    await mountFence({ fix: DEVICE_FIX, locale: 'zh-CN' })
    await enterEdit()
    showToast.mockClear()

    saveButton().click()
    await flush()

    const alert = mounted?.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('请输入围栏名称')
    expect(apiMocks.setDeviceFence).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })

  it('clears the name alert once the name is filled', async () => {
    await mountFence({ fix: DEVICE_FIX, locale: 'zh-CN' })
    await enterEdit()

    saveButton().click()
    await flush()

    const input = mounted?.host.querySelector<HTMLInputElement>('input[maxlength="16"]')
    if (!input) throw new Error('name input is missing')
    input.value = '家'
    input.dispatchEvent(new Event('input'))
    await flush()

    expect(mounted?.host.querySelector('[role="alert"]')).toBeNull()
  })

  it('disables Save while no centre is set', async () => {
    await mountFence({ locale: 'zh-CN' })
    await enterEdit()
    showToast.mockClear()

    const save = saveButton()
    expect(save.disabled).toBe(true)
    save.click()
    await flush()

    expect(mounted?.host.querySelector('[role="alert"]')).toBeNull()
    expect(apiMocks.setDeviceFence).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })
})

describe('fence save gating and feedback', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('keeps Save disabled until the stored fence is edited', async () => {
    await mountFence({ fence: STORED })
    await enterEdit()

    const tabpanel = fenceTabpanel()
    expect(drawerButton(tabpanel, 'Save')?.disabled).toBe(true)

    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    expect(drawerButton(tabpanel, 'Save')?.disabled).toBe(false)

    drawerButton(tabpanel, 'Cancel')?.click()
    await flush()
    await flush()
    await enterEdit()
    expect(drawerButton(fenceTabpanel(), 'Save')?.disabled).toBe(true)
  })

  it('enables Save when only the name changes', async () => {
    await mountFence({ fence: STORED })
    await enterEdit()
    expect(drawerButton(fenceTabpanel(), 'Save')?.disabled).toBe(true)

    fillFenceName('Front gate')
    await flush()
    expect(drawerButton(fenceTabpanel(), 'Save')?.disabled).toBe(false)
  })

  it('treats backend-truncated coordinates as unchanged on re-entry', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)
    apiMocks.getDeviceFence.mockResolvedValue({
      id: 7,
      name: 'Home',
      lng: 114.05872,
      lat: 22.648846,
      radius: 300,
    })

    longPressPick(fake, { lng: 114.058721, lat: 22.648846 })
    await flush()

    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()
    await flush()
    await flush()
    await flush()
    expect(apiMocks.setDeviceFence).toHaveBeenCalledTimes(1)

    await enterEdit()
    expect(drawerButton(fenceTabpanel(), 'Save')?.disabled).toBe(true)
  })

  it('keeps Save enabled after a failed save and restores the stored centre on Cancel', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    apiMocks.setDeviceFence.mockRejectedValueOnce(new Error('save failed'))

    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceFence).toHaveBeenCalledTimes(1)
    expect(drawerButton(fenceTabpanel(), 'Save')?.disabled).toBe(false)
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])

    drawerButton(fenceTabpanel(), 'Cancel')?.click()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
    expect(drawerButton(fenceTabpanel(), 'Edit')).toBeDefined()
  })

  it('disables Delete fence while a save is in flight', async () => {
    const save = deferred<undefined>()
    apiMocks.setDeviceFence.mockReturnValue(save.promise)
    await mountFence({ fence: STORED })
    await enterEdit()
    fenceTabpanel()?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()

    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()

    expect(drawerButton(fenceTabpanel(), 'Delete fence')?.disabled).toBe(true)
    expect(drawerButton(fenceTabpanel(), 'Cancel')?.disabled).toBe(true)
    save.resolve(undefined)
    await flush()
    await flush()
  })

  it('confirms the save with a toast and returns to the view state', async () => {
    await mountFence({ fence: STORED })
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)
    const tabpanel = fenceTabpanel()
    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()

    drawerButton(tabpanel, 'Save')?.click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceFence).toHaveBeenCalledWith(1848581, {
      lat: 22.648,
      lng: 114.061,
      radius: 350,
      name: 'Home',
    })
    expect(showToast).toHaveBeenCalledWith('Fence saved.')
    expect(fenceTabpanel()?.querySelector('input[type="range"]')).toBeNull()
    expect(drawerButton(fenceTabpanel(), 'Edit')).toBeDefined()
  })

  it('refits the refreshed stored fence circle after saving', async () => {
    const saved: DeviceFence = { id: 7, name: 'Home', lng: 114.07, lat: 22.65, radius: 400 }
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)
    apiMocks.getDeviceFence.mockResolvedValue(saved)
    fenceTabpanel()?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    const boundsBefore = fake.calls.bounds.length

    drawerButton(fenceTabpanel(), 'Save')?.click()
    await flush()
    await flush()

    expect(fake.calls.bounds.length).toBeGreaterThan(boundsBefore)
    expectCircleFit(fake, saved)
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })
})

describe('unified fence tab state', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  it('keeps the editing draft when another tab is opened and resumes on the fence tab', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    fillFenceName('Garden')
    await flush()

    selectTab('Device location')
    await flush()
    await flush()
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')
    expect(drawerRegion()?.querySelector('input[type="range"]')).toBeNull()

    selectTab('Fence location')
    await flush()
    await flush()
    const tabpanel = fenceTabpanel()
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location')
    expect(tabpanel?.querySelector<HTMLInputElement>('input[type="range"]')?.value).toBe('300')
    expect(tabpanel?.querySelector<HTMLInputElement>('input[maxlength="16"]')?.value).toBe('Garden')
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
  })

  it('keeps the drawer open on a map tap while editing the fence', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(false)

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()

    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(fenceTabpanel()?.querySelector('input[type="range"]')).not.toBeNull()
  })

  it('keeps fence editing active on the device tab and saves the long-press pick', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    await enterEdit()
    apiMocks.setDeviceFence.mockResolvedValue(undefined)

    selectTab('Device location')
    await flush()
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')

    fake.calls.mapHandlers.click?.[0]?.()
    await flush()
    expect(drawerRegion()?.classList.contains('base-drawer-collapsed')).toBe(false)

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    await flush()

    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Fence location')
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    expect(tabLabels()).toEqual([
      'My location',
      'Device location',
      'Fence location',
      'Fence location (old)',
    ])
    const tabpanel = fenceTabpanel()
    expect(drawerButton(tabpanel, 'Cancel')).toBeDefined()
    const save = drawerButton(tabpanel, 'Save')
    expect(save).toBeDefined()
    expect(save?.disabled).toBe(false)

    save?.click()
    await flush()
    await flush()

    expect(apiMocks.setDeviceFence).toHaveBeenCalledWith(1848581, {
      lat: 22.65,
      lng: 114.07,
      radius: 300,
      name: 'Home',
    })
  })

  it('does not change the fence on a long press from another tab outside edit mode', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, fence: STORED })
    selectTab('Device location')
    await flush()
    expect(drawerRegion()?.getAttribute('aria-label')).toBe('Device location')

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([STORED.lng, STORED.lat])
    expect(tabLabels()).toEqual(['My location', 'Device location', 'Fence location'])
    expect(drawerButton(fenceTabpanel(), 'Save')).toBeUndefined()
    expect(apiMocks.setDeviceFence).not.toHaveBeenCalled()
  })
})

describe('fence editor entry focus', () => {
  const STORED: DeviceFence = { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 }

  function fenceInputs() {
    const tabpanel = fenceTabpanel()
    return {
      name: tabpanel?.querySelector<HTMLInputElement>('input[maxlength="16"]') ?? null,
      radius: tabpanel?.querySelector<HTMLInputElement>('input[type="range"]') ?? null,
    }
  }

  function expectInputsUnfocused(): void {
    const { name, radius } = fenceInputs()
    expect(document.activeElement).not.toBe(name)
    expect(document.activeElement).not.toBe(radius)
  }

  it('drops a WebView-restored name input focus after the edit tap swaps the drawer', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    const edit = drawerButton(fenceTabpanel(), 'Edit')
    if (!edit) throw new Error('edit button is missing')
    edit.focus()
    edit.click()
    queueMicrotask(() => fenceInputs().name?.focus())
    await flush()
    await flush()

    expectInputsUnfocused()
  })

  it('keeps focus off the fence inputs when a device without a fence enters the editor', async () => {
    await mountFence({ fix: DEVICE_FIX })
    await flush()
    await flush()

    expect(fenceInputs().name).not.toBeNull()
    expectInputsUnfocused()
  })
})
