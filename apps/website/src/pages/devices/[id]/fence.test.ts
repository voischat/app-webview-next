// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { installJsdomStubs } from '~/test/jsdom'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/bridge/location-bridge'
import { LOCATION_ERR_PERMISSION_DENIED } from '~/bridge/location-bridge'
import { wgs84ToGcj02 } from '~/utils/geo/coords'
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
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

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
  fakeAmapHolder.current = null
  locationSource.current = null
  showToast.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
})

function meMarkers(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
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

function fenceTabpanel(): HTMLElement | null | undefined {
  return mounted?.host.querySelector<HTMLElement>('[role="region"] [role="tabpanel"]')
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
  const mapValue = fake.calls.maps[0]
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

function tabLabels(): string[] {
  return [...(mounted?.host.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].map(
    (tab) => tab.textContent?.trim() ?? '',
  )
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
  } = {},
) {
  const fake = createFakeAmap(true, options.geocoder ?? null)
  fakeAmapHolder.current = fake
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceFence.mockResolvedValue(options.fence ?? null)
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
    url: '/devices/1848581/fence',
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
  it('draws the phone fix as a bubbled me marker', async () => {
    const fake = await mountFence()

    const markers = meMarkers(fake.calls)
    expect(markers).toHaveLength(1)
    expect(markers[0]?.position).toEqual([114.061, 22.648])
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

  it('opens the editor drawer on the fence tab on entry', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
    expect(panel?.getAttribute('aria-label')).toBe('Electronic fence')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('114.06100, 22.64800')
    expect([...(panel?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent)).toEqual([
      'Fence radius',
    ])
    expect(panel?.textContent).toContain('Fence radius')
    expect(panel?.textContent).toContain('300 m')
    expect(panel?.textContent).not.toContain('Coordinate')
    expect(panel?.querySelector('input[maxlength="16"]')).not.toBeNull()
    expect(
      [...(panel?.querySelectorAll<HTMLButtonElement>('button') ?? [])].some(
        (button) => button.textContent?.trim() === 'Save',
      ),
    ).toBe(true)
    expect(panel?.textContent).toContain('Delete fence')
  })

  it('switches the drawer between the fence and my location tabs', async () => {
    await mountFence({ source: createEmptyLocationSource() })

    const panel = () => mounted?.host.querySelector<HTMLElement>('[role="region"]')
    expect(panel()?.getAttribute('aria-label')).toBe('Electronic fence')
    expect(panel()?.textContent).toContain('Press and hold the map to set the fence centre')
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
      (tab) => tab.textContent?.trim() === 'Electronic fence',
    )
    fenceTab?.click()
    await flush()
    await flush()

    expect(panel()?.getAttribute('aria-label')).toBe('Electronic fence')
    expect(panel()?.querySelector('input[maxlength="16"]')).not.toBeNull()
  })

  it('switches to the me tab and expands from the map button without a fix', async () => {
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

    const panel = () => mounted?.host.querySelector<HTMLElement>('[role="region"]')
    panel()?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
    await flush()
    expect(panel()?.classList.contains('base-drawer-collapsed')).toBe(true)

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    expect(panel()?.getAttribute('aria-label')).toBe('My location')
    expect(panel()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel()?.textContent).toContain('Getting my location')
    expect(panel()?.querySelectorAll('.modal-action')).toHaveLength(1)

    const retry = [...(panel()?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()
    retry?.click()
    await flush()
    await flush()

    expect(starts).toHaveLength(2)
  })

  it('offers retry in the me drawer when permission is denied', async () => {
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

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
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

  it('shows the reverse-geocoded address seeded from the realtime fix', async () => {
    const fake = await mountFence({
      fix: DEVICE_FIX,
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
    await mountFence({ fix: DEVICE_FIX })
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

    expect(fake.calls.setCenters.at(-1)).toEqual([converted.lng, converted.lat])
  })

  it('seeds from the day last track point when the realtime route fails', async () => {
    const fake = await mountFence({ realtimeError: true, fallbackFix: DEVICE_FIX })
    await flush()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)
    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
  })

  it('shows the long-press hint on a map tap without setting a pending centre', async () => {
    const fake = await mountFence({ fix: DEVICE_FIX, locale: 'zh-CN' })
    const point = { lng: 114.07, lat: 22.65 }
    const { x, y } = mapPointPixel(fake, point)
    const fitsBefore = fake.calls.fits.length

    vi.useFakeTimers()
    try {
      clickMap(mapContainer(), 'mousedown', x, y)
      vi.advanceTimersByTime(120)
      clickMap(window, 'mouseup', x, y)
      await nextTick()

      expect(mounted?.host.textContent).toContain('长按设置围栏')
      expect(drawerButton(fenceTabpanel(), '取消')).toBeUndefined()
      expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
      expect(fake.calls.fits).toHaveLength(fitsBefore)

      vi.advanceTimersByTime(1600)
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
    const fitsBefore = fake.calls.fits.length
    const centresBefore = fake.calls.setCenters.length

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()

    expect(document.body.textContent).not.toContain('Set the fence here?')
    expect(document.body.querySelector('.z-120')).toBeNull()
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])
    expect(fake.calls.fits).toHaveLength(fitsBefore + 1)
    expect(fake.calls.fitImmediate.at(-1)).toBe(false)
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

    longPressPick(fake, { lng: 114.07, lat: 22.65 })
    await flush()
    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.07, 22.65])

    const fitsBefore = fake.calls.fits.length
    const tabpanel = fenceTabpanel()
    drawerButton(tabpanel, 'Cancel')?.click()
    await flush()

    expect(fake.calls.circleCalls.at(-1)?.options.center).toEqual([114.061, 22.648])
    expect(fake.calls.fits).toHaveLength(fitsBefore + 1)
    expect(fake.calls.fitImmediate.at(-1)).toBe(false)
    expect(drawerButton(tabpanel, 'Cancel')).toBeUndefined()
    expect(drawerButton(tabpanel, 'Save')).toBeDefined()
  })

  it('saves the pending pick straight from the drawer', async () => {
    const fake = await mountFence()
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
  })

  it('never lets a late fix overwrite a saved pick', async () => {
    const answer = deferred<TrackPoint | null>()
    const fake = await mountFence({ answer: answer.promise })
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
      const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
      if (!panel) throw new Error('panel is missing')
      const record = recorder.records.find((item) => item.elements.includes(panel))
      if (!record) throw new Error('drawer observer is missing')
      // SAFETY: the drawer measurement reads only height from the returned rect.
      rect = vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({ height } as DOMRect)
      record.trigger()
      await flush()
      await flush()
      await run({ fake: calls, panel })
    } finally {
      rect?.mockRestore()
      recorder.restore()
    }
  }

  it('fits the picker with the measured drawer height', async () => {
    await withMeasuredDrawer(433, ({ fake }) => {
      expect(fake.fitAvoids.at(-1)).toEqual([40, 445, 40, 40])
      expect(fake.fitImmediate.at(-1)).toBe(false)
    })
  })

  it('refits the picker to the peek band when the drawer folds', async () => {
    await withMeasuredDrawer(433, async ({ fake, panel }) => {
      panel.querySelector<HTMLButtonElement>('button[aria-expanded]')?.click()
      await flush()
      await flush()

      expect(fake.fitAvoids.at(-1)).toEqual([40, 56, 40, 40])
      expect(fake.fitImmediate.at(-1)).toBe(false)
    })
  })
})

describe('fence drawer radius control', () => {
  it('keeps the radius slider and step buttons inside the fence tab panel', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: { id: 7, name: 'Home', lng: 114.061, lat: 22.648, radius: 300 },
    })

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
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

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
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

  function selectTab(label: string): void {
    const tab = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])].find(
      (item) => item.textContent?.trim() === label,
    )
    tab?.click()
  }

  function tabAddress(): string {
    return fenceTabpanel()?.querySelector('p[aria-live="polite"]')?.textContent?.trim() ?? ''
  }

  it('shows the stored fence location and radius on the old tab', async () => {
    await mountFence({
      fix: DEVICE_FIX,
      fence: STORED,
      geocoder: [{ status: 'complete', address: '广东省深圳市龙岗区坂田街道神舟天运大厦' }],
    })

    expect(tabLabels()).toEqual(['Electronic fence', 'Electronic fence (old)', 'My location'])
    await vi.waitFor(
      () => {
        expect(mounted?.host.textContent).toContain('神舟天运大厦')
      },
      { timeout: 3000 },
    )

    const tabpanel = fenceTabpanel()
    tabpanel?.querySelector<HTMLButtonElement>('button[aria-label="+50"]')?.click()
    await flush()
    expect(tabpanel?.querySelector('dd')?.textContent?.trim()).toBe('350 m')

    selectTab('Electronic fence (old)')
    await flush()

    const panel = mounted?.host.querySelector<HTMLElement>('[role="region"]')
    expect(panel?.getAttribute('aria-label')).toBe('Electronic fence (old)')
    expect(tabAddress()).toBe('广东省深圳市龙岗区坂田街道神舟天运大厦')
    expect(panel?.textContent).toContain('Home')
    expect(
      [...(tabpanel?.querySelectorAll('dt') ?? [])].map((dt) => dt.textContent?.trim()),
    ).toEqual(['Coordinates', 'Fence radius', 'Coordinate system'])
    expect(
      [...(tabpanel?.querySelectorAll('dd') ?? [])].map((dd) => dd.textContent?.trim()),
    ).toEqual(['114.061000, 22.648000', '300 m', 'GCJ-02'])
    expect(tabpanel?.querySelector('input[maxlength="16"]')).toBeNull()
    expect(tabpanel?.querySelector('input[type="range"]')).toBeNull()
    expect(drawerButton(tabpanel, 'Save')).toBeUndefined()
  })

  it('hides the old location tab when the device has no stored fence', async () => {
    await mountFence({ fix: DEVICE_FIX })

    expect(tabLabels()).toEqual(['Electronic fence', 'My location'])
    expect(mounted?.host.textContent).not.toContain('Electronic fence (old)')
  })

  it('falls back to five-decimal coordinates on the old tab while the address lookup fails', async () => {
    await mountFence({ fix: DEVICE_FIX, fence: STORED })
    selectTab('Electronic fence (old)')
    await flush()
    await flush()

    expect(tabAddress()).toBe('114.06100, 22.64800')
  })
})

describe('fence form errors', () => {
  function saveButton(): HTMLButtonElement {
    const button = [...(mounted?.host.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
      (item) => item.textContent?.trim() === '保存',
    )
    if (!button) throw new Error('save button is missing')
    return button
  }

  it('renders the name-required alert inline and never toasts', async () => {
    await mountFence({ fix: DEVICE_FIX, locale: 'zh-CN' })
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

    saveButton().click()
    await flush()

    const input = mounted?.host.querySelector<HTMLInputElement>('input[maxlength="16"]')
    if (!input) throw new Error('name input is missing')
    input.value = '家'
    input.dispatchEvent(new Event('input'))
    await flush()

    expect(mounted?.host.querySelector('[role="alert"]')).toBeNull()
  })

  it('renders the pick-centre alert form-level when no centre is set', async () => {
    await mountFence({ locale: 'zh-CN' })
    showToast.mockClear()

    saveButton().click()
    await flush()

    const alert = mounted?.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('请先在地图上选择围栏中心')
    expect(apiMocks.setDeviceFence).not.toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
  })
})
