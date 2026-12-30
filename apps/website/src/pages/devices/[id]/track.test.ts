// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { createFakeAmap, type FakeAmapCalls, type MarkerCall } from '~/test/fake-amap'
import { createFakeLocationSource } from '~/test/fake-location-source'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { BridgeLocation } from '~/bridge/location-bridge'
import { LOCATION_ERR_PERMISSION_DENIED } from '~/bridge/location-bridge'
import type { Device, TrackPoint } from '~/api/device'
import TrackPage from './track.vue'

const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return { useAMap: () => ({ ...useAMap(), loadAMap: loadAMapMock }) }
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
  getDeviceTrack: vi.fn(),
  getDeviceRealtimeLocation: vi.fn(),
  getRecentTrackPoint: vi.fn(),
  getDeviceFence: vi.fn(),
  setDeviceFence: vi.fn(),
  deleteDeviceFence: vi.fn(),
  getDeviceTrackMode: vi.fn(),
  setDeviceTrackMode: vi.fn(),
  getDeviceFenceAlertMode: vi.fn(),
  setDeviceFenceAlertMode: vi.fn(),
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

const TRACK: TrackPoint[] = [
  { lng: 114.0605, lat: 22.6475, time: '2026-12-07 10:00:00', radius: 0, coordType: 0 },
  { lng: 114.061, lat: 22.648, time: '2026-12-07 10:05:00', radius: 0, coordType: 0 },
]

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
  showToast.mockReset()
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  window.innerWidth = originalInnerWidth
})

function localDate(offsetDays: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function calendarDialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
}

function calendarDayButton(value: string): HTMLElement {
  const day = [
    ...(calendarDialog()?.querySelectorAll<HTMLElement>('[data-slot="calendar-day"]') ?? []),
  ].find((element) => element.getAttribute('data-value') === value)
  if (!day) throw new Error(`calendar day ${value} is missing`)
  return day
}

async function openCalendar(): Promise<void> {
  datePill()?.click()
  await flush()
  await flush()
}

async function confirmCalendarDate(value: string): Promise<void> {
  if (!calendarDialog()) await openCalendar()
  calendarDayButton(value).click()
  await new Promise((resolve) => setTimeout(resolve, 80))
  await flush()
  await flush()
}

async function cancelCalendar(): Promise<void> {
  if (!calendarDialog()) return
  calendarDialog()?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  )
  await new Promise((resolve) => setTimeout(resolve, 80))
  await flush()
}

function datePill(): HTMLButtonElement | null {
  return mounted?.host.querySelector<HTMLButtonElement>('.date-pill') ?? null
}

function hasPillCue(button: HTMLButtonElement | null): boolean {
  return [...(button?.classList ?? [])].some((name) => name.startsWith('date-pill-cue-'))
}

function pressOutside(): void {
  const init = {
    pointerType: 'mouse',
    button: 0,
    clientX: 4,
    clientY: 4,
    bubbles: true,
    cancelable: true,
  }
  document.body.dispatchEvent(new PointerEvent('pointerdown', init))
  document.body.dispatchEvent(new PointerEvent('pointerup', init))
}

function meMarkers(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
}

function tapFirstTrackPoint(fake: ReturnType<typeof createFakeAmap>): void {
  const layer = fake.calls.massMarks.at(-1)
  const item = layer?.data[0]
  if (!layer || !item) throw new Error('track mass-marks layer is missing')
  layer.clickHandlers[0]?.({ data: item })
}

function tapMap(fake: ReturnType<typeof createFakeAmap>): void {
  fake.calls.mapHandlers.click?.at(-1)?.()
}

function panelEl(): HTMLElement | null {
  return mounted?.host.querySelector<HTMLElement>('[role="region"]') ?? null
}

function tabLabels(panel: HTMLElement | null): string[] {
  return [...(panel?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])].map(
    (tab) => tab.textContent?.trim() ?? '',
  )
}

async function mountTrack(
  options: {
    fixError?: boolean
    fallbackFix?: TrackPoint | null
    source?: RealtimeLocationSource
    track?: (date: string) => Promise<TrackPoint[]>
  } = {},
) {
  const fake = createFakeAmap()
  loadAMapMock.mockResolvedValue(fake.amap)
  apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
  apiMocks.getDeviceTrack.mockImplementation((_deviceId: number, date: string) =>
    options.track ? options.track(date) : Promise.resolve(TRACK),
  )
  if (options.fixError) {
    apiMocks.getDeviceRealtimeLocation.mockRejectedValue(new Error('位置不可用'))
  } else {
    apiMocks.getDeviceRealtimeLocation.mockResolvedValue(TRACK.at(-1) ?? null)
  }
  apiMocks.getRecentTrackPoint.mockResolvedValue(options.fallbackFix ?? null)
  apiMocks.getDeviceTrackMode.mockResolvedValue('high')
  apiMocks.getDeviceFenceAlertMode.mockResolvedValue('low')
  locationSource.current = options.source ?? createFakeLocationSource(FIX)
  mounted = await mountPage(TrackPage, {
    path: '/devices/:id/track',
    url: '/devices/1848581/track',
  })
  await flush()
  await flush()
  return fake
}

async function mountTrackDay(
  options: Parameters<typeof mountTrack>[0] = {},
): Promise<ReturnType<typeof mountTrack>> {
  const fake = await mountTrack(options)
  await flush()
  return fake
}

describe('track page location wiring', () => {
  it('draws the phone fix as the me marker', async () => {
    const fake = await mountTrack()

    const markers = meMarkers(fake.calls)
    expect(markers).toHaveLength(1)
    expect(markers[0]?.position).toEqual([114.061, 22.648])
  })

  it('centres the camera on the fix from the locate-me button', async () => {
    const fake = await mountTrack()

    const locate = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="My location"]',
    )
    expect(locate).not.toBeNull()
    if (!locate) throw new Error('locate-me button is missing')

    fake.calls.setCenters.length = 0
    locate.click()

    expect(fake.calls.setCenters.at(-1)).toEqual([114.061, 22.648])
  })

  it('lands a tapped track point above the centre, clear of its panel', async () => {
    const fake = await mountTrackDay()

    tapFirstTrackPoint(fake)
    await flush()

    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([114.0605, 22.6475])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-202)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('lifts a tapped track point by half the measured panel height', async () => {
    const fake = await mountTrackDay()
    const panel = panelEl()
    if (!panel) throw new Error('panel is missing')
    // SAFETY: the panel height measurement reads only height from the returned rect.
    const rect = vi
      .spyOn(panel, 'getBoundingClientRect')
      .mockReturnValue({ height: 500 } as DOMRect)
    try {
      tapFirstTrackPoint(fake)
      await flush()

      const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([114.0605, 22.6475])
      expect(pixel?.getX()).toBeCloseTo(0)
      expect(pixel?.getY()).toBeCloseTo(-250)
      expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    } finally {
      rect.mockRestore()
    }
  })

  it('opens the track tab with its step range from a track point', async () => {
    const fake = await mountTrackDay()

    tapFirstTrackPoint(fake)
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('Track location')
    expect(tabLabels(panel)).toEqual(['My location', 'Device location', 'Track location'])
    expect(panel?.textContent).toContain('1/2')
  })

  it('opens the device tab from the device marker', async () => {
    const fake = await mountTrack()

    fake.calls.markers.find((marker) => marker.title === 'Device location')?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    expect(panelEl()?.textContent).toContain('10:05:00')
  })

  it('draws the device marker and its tab from the realtime fix', async () => {
    const fake = await mountTrack()

    const marker = fake.calls.markers.filter((call) => call.title === 'Device location').at(-1)
    expect(marker?.position).toEqual([114.061, 22.648])

    marker?.clickHandlers[0]?.()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('Device location')
    expect(panelEl()?.textContent).toContain('10:05:00')
  })

  it('keeps rendering the day when the realtime fix fails', async () => {
    const fake = await mountTrackDay({ fixError: true })

    expect(fake.calls.polylines).toBe(1)
    expect(fake.calls.markers.map((call) => call.title)).toContain('2026-12-07 10:05:00')
    expect(fake.calls.maps.length).toBeGreaterThan(0)
    expect(mounted?.host.textContent).not.toContain('位置不可用')
    expect(mounted?.host.textContent).not.toContain('Try again')
  })

  it('falls back to the day last track point when the realtime route fails', async () => {
    const fake = await mountTrack({ fixError: true, fallbackFix: TRACK.at(-1) ?? null })
    await flush()

    expect(apiMocks.getRecentTrackPoint).toHaveBeenCalledWith(1848581)
    const marker = fake.calls.markers.filter((call) => call.title === 'Device location').at(-1)
    expect(marker?.position).toEqual([114.061, 22.648])
  })

  it('opens the My location tab from the viewer dot', async () => {
    const fake = await mountTrack()

    meMarkers(fake.calls)[0]?.clickHandlers[0]?.()
    await flush()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('My location')
    expect(panel?.textContent).toContain('My live location')
    expect(panel?.textContent).toContain('±15 m')
    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([114.061, 22.648])
    expect(pixel?.getY()).toBeCloseTo(-202)
  })

  it('keeps the My location tab first and offers retry while tracking without a fix', async () => {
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
    await mountTrack({ source: trackingSource })

    expect(tabLabels(panelEl())?.[0]).toBe('My location')

    mounted?.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()
    await flush()
    await flush()

    const panel = panelEl()
    expect(panel?.getAttribute('aria-label')).toBe('My location')
    expect(panel?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(panel?.textContent).toContain('Getting my location')
    expect(panel?.querySelectorAll('.modal-action')).toHaveLength(1)

    const retry = [...(panel?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? [])].find(
      (button) => button.textContent?.trim() === 'Try again',
    )
    expect(retry).toBeDefined()
    retry?.click()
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
    await mountTrack({ source: deniedSource })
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

  it('steps the day points from the track tab', async () => {
    const fake = await mountTrackDay()

    tapFirstTrackPoint(fake)
    await flush()

    const next = [...panelEl()!.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('Next'),
    )
    next?.click()
    await flush()

    expect(panelEl()?.textContent).toContain('2/2')
    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([114.061, 22.648])
    expect(pixel?.getY()).toBeCloseTo(-202)
  })

  it('never queries a fence', async () => {
    await mountTrack()

    expect(apiMocks.getDeviceFence).not.toHaveBeenCalled()
  })

  it('folds the sheet to its strip when the map is tapped', async () => {
    const fake = await mountTrackDay()
    tapFirstTrackPoint(fake)
    await flush()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)

    tapMap(fake)
    await flush()

    expect(panelEl()).not.toBeNull()
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(true)
  })

  it('keeps only the navigate action on point tabs and none on My location', async () => {
    const fake = await mountTrackDay()
    tapFirstTrackPoint(fake)
    await flush()

    expect(panelEl()?.querySelectorAll('.modal-action')).toHaveLength(1)

    panelEl()?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[0]?.click()
    await flush()
    await flush()

    expect(panelEl()?.getAttribute('aria-label')).toBe('My location')
    expect(panelEl()?.querySelectorAll('.modal-action')).toHaveLength(0)
  })

  it('opens the point list over the folded sheet, folds it from the map and packs it up from the rail', async () => {
    const fake = await mountTrackDay()
    const listButton = () =>
      mounted?.host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')
    const sheet = () =>
      mounted?.host.querySelector<HTMLElement>('[role="region"][aria-label="Track points"]')
    const pointSheet = () =>
      mounted?.host.querySelector<HTMLElement>('[role="region"][aria-label="Track location"]')

    expect(pointSheet()?.classList.contains('base-drawer-collapsed')).toBe(true)
    expect(listButton()).not.toBeNull()

    listButton()?.click()
    await flush()

    expect(sheet()).not.toBeNull()
    expect(sheet()?.querySelector('h2')?.textContent).toContain('Track points')
    expect(sheet()?.querySelectorAll('[data-track-row]')).toHaveLength(2)
    expect(sheet()?.querySelector('.i-ph-x')).toBeNull()
    expect(sheet()?.classList.contains('base-drawer-collapsed')).toBe(false)
    expect(listButton()).toBeNull()
    expect(pointSheet()?.classList.contains('base-drawer-hidden')).toBe(true)

    tapMap(fake)
    await flush()

    expect(sheet()).not.toBeNull()
    expect(sheet()?.classList.contains('base-drawer-collapsed')).toBe(true)
    expect(listButton()).not.toBeNull()

    listButton()?.click()
    await new Promise((resolve) => setTimeout(resolve, 80))

    expect(sheet()).toBeNull()
    expect(pointSheet()?.classList.contains('base-drawer-hidden')).toBe(false)
  })

  it('navigates to the open point with the fix as the start', async () => {
    const fake = await mountTrackDay()
    tapFirstTrackPoint(fake)
    await flush()

    const navigate = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? []),
    ].find((button) => button.textContent?.includes('Navigate to them'))
    navigate?.click()
    await flush()

    const iframe = mounted?.host.querySelector<HTMLIFrameElement>(
      'iframe[src*="uri.amap.com/navigation"]',
    )
    expect(iframe?.getAttribute('src')).toBe(
      'https://uri.amap.com/navigation?to=114.060500,22.647500&from=114.061000,22.648000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('closes the AMap fallback overlay from its header back button', async () => {
    const fake = await mountTrackDay()
    tapFirstTrackPoint(fake)
    await flush()

    const navigate = [
      ...(panelEl()?.querySelectorAll<HTMLButtonElement>('.modal-action') ?? []),
    ].find((button) => button.textContent?.includes('Navigate to them'))
    navigate?.click()
    await flush()

    const overlay = mounted?.host.querySelector<HTMLElement>('div.fixed.inset-0.z-50')
    expect(overlay?.querySelector('h1')?.textContent).toContain('Navigate to them')
    overlay?.querySelector<HTMLButtonElement>('button[aria-label="Back"]')?.click()
    await flush()

    expect(mounted?.host.querySelector('iframe[src*="uri.amap.com/navigation"]')).toBeNull()
  })
})

function dialogWithTitle(title: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]')].find(
      (content) =>
        content.querySelector('[data-slot="dialog-title"]')?.textContent?.trim() === title,
    ) ?? null
  )
}

function dialogButton(dialog: HTMLElement, label: string): HTMLButtonElement {
  const button = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
    (element) => element.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

async function cancelDialog(title: string): Promise<void> {
  const dialog = dialogWithTitle(title)
  if (!dialog) throw new Error(`${title} dialog is missing`)
  dialogButton(dialog, 'Cancel').click()
  await flush()
}

describe('track page date pill', () => {
  it('labels the pill with today over the map and has no header action button', async () => {
    await mountTrack()

    const now = new Date()
    const pill = datePill()
    expect(pill).not.toBeNull()
    expect(pill?.textContent?.trim()).toBe(
      `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`,
    )
    const tokens = (pill?.getAttribute('class') ?? '').split(/\s+/)
    expect(tokens).toContain('bg-surface-elevated')
    expect(tokens).toContain('text-text-primary')
    expect(tokens).not.toContain('bg-danger')
    expect(pill?.querySelector('.i-ph-calendar-blank')).not.toBeNull()
    expect(mounted?.host.querySelector('header button[aria-label="Select date"]')).toBeNull()
    expect(mounted?.host.querySelector('p.bottom-6')).toBeNull()
    expect(calendarDialog()).toBeNull()

    if (mounted) disposePage(mounted)
    mounted = await mountPage(TrackPage, {
      path: '/devices/:id/track',
      url: '/devices/1848581/track',
      locale: 'zh-CN',
    })
    await flush()
    await flush()
    expect(datePill()?.textContent?.trim()).toBe(
      `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`,
    )
    expect(calendarDialog()).toBeNull()
  })

  it('starts with the calendar closed, opens it from the pill, and closes it from the blank area without changing the date', async () => {
    await mountTrack()
    const now = new Date()
    const label = `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`
    expect(calendarDialog()).toBeNull()

    await openCalendar()

    expect(calendarDialog()).not.toBeNull()
    expect(calendarDialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
      'Select date',
    )

    await cancelCalendar()
    expect(calendarDialog()).toBeNull()

    await openCalendar()
    expect(calendarDialog()).not.toBeNull()
    pressOutside()
    await flush()
    expect(calendarDialog()).toBeNull()
    expect(datePill()?.textContent?.trim()).toBe(label)
    expect(apiMocks.getDeviceTrack).toHaveBeenCalledTimes(1)
  })

  it('loads today on entry and labels the pill with the full date', async () => {
    const fake = await mountTrack({ track: () => Promise.resolve(TRACK) })
    const rail = () =>
      mounted?.host.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')
    const now = new Date()

    expect(apiMocks.getDeviceTrack).toHaveBeenCalledWith(1848581, localDate(0))
    expect(showToast).not.toHaveBeenCalled()
    expect(fake.calls.maps).toHaveLength(1)
    expect(calendarDialog()).toBeNull()
    expect(datePill()?.textContent?.trim()).toBe(
      `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`,
    )
    const chosenTokens = (datePill()?.getAttribute('class') ?? '').split(/\s+/)
    expect(chosenTokens).toContain('bg-surface-elevated')
    expect(chosenTokens).toContain('text-text-primary')
    expect(chosenTokens).not.toContain('bg-danger')
    expect(chosenTokens).not.toContain('text-danger-text')
    expect(rail()?.hasAttribute('disabled')).toBe(false)
  })

  it('leaves the pill alone on map interaction', async () => {
    const fake = await mountTrackDay()

    expect(hasPillCue(datePill())).toBe(false)

    tapMap(fake)
    await flush()

    expect(hasPillCue(datePill())).toBe(false)
    const now = new Date()
    expect(datePill()?.textContent?.trim()).toBe(
      `${now.getMonth() + 1}/${now.getDate()}/${now.getFullYear()}`,
    )
  })

  it('closes the calendar modal on Escape and reopens it from the pill', async () => {
    await mountTrack()
    await openCalendar()
    expect(calendarDialog()).not.toBeNull()

    calendarDialog()?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flush()
    expect(calendarDialog()).toBeNull()

    await openCalendar()
    expect(calendarDialog()).not.toBeNull()
  })

  it('keeps the point panel as the only expanded drawer when the date modal opens over it', async () => {
    const fake = await mountTrackDay()
    tapFirstTrackPoint(fake)
    await flush()
    expect(panelEl()?.getAttribute('aria-label')).toBe('Track location')
    expect(panelEl()?.classList.contains('base-drawer-collapsed')).toBe(false)

    await openCalendar()

    expect(calendarDialog()).not.toBeNull()
    expect(document.querySelector('section.base-drawer[aria-label="Select date"]')).toBeNull()
    const expanded = [...document.querySelectorAll('section.base-drawer')].filter(
      (drawer) => !drawer.classList.contains('base-drawer-collapsed'),
    )
    expect(expanded).toHaveLength(1)
    expect(expanded[0]?.getAttribute('aria-label')).toBe('Track location')
  })
})

describe('track page rail settings', () => {
  it('opens the fence reporting modal in place without navigating', async () => {
    await mountTrack()
    expect(dialogWithTitle('Fence reporting settings')).toBeNull()

    const button = mounted?.host.querySelector<HTMLButtonElement>(
      'button[aria-label="Fence reporting settings"]',
    )
    expect(button).not.toBeNull()
    expect(button?.getAttribute('aria-haspopup')).toBe('dialog')
    button?.click()
    await flush()
    await flush()

    expect(mounted?.router.currentRoute.value.path).toBe('/devices/1848581/track')
    const dialog = dialogWithTitle('Fence reporting settings')
    expect(dialog).not.toBeNull()
    expect(dialog?.querySelector('[role="radiogroup"]')).not.toBeNull()
    expect(apiMocks.getDeviceFenceAlertMode).toHaveBeenCalledWith(1848581)
    expect(apiMocks.getDeviceTrackMode).not.toHaveBeenCalled()
  })

  it('closes from the cancel button and mounts a fresh modal when reopened', async () => {
    await mountTrack()

    mounted?.host
      .querySelector<HTMLButtonElement>('button[aria-label="Fence reporting settings"]')
      ?.click()
    await flush()
    await flush()
    expect(apiMocks.getDeviceFenceAlertMode).toHaveBeenCalledTimes(1)

    await cancelDialog('Fence reporting settings')
    expect(dialogWithTitle('Fence reporting settings')).toBeNull()

    mounted?.host
      .querySelector<HTMLButtonElement>('button[aria-label="Fence reporting settings"]')
      ?.click()
    await flush()
    await flush()

    expect(dialogWithTitle('Fence reporting settings')).not.toBeNull()
    expect(
      dialogWithTitle('Fence reporting settings')?.querySelector('[role="radiogroup"]'),
    ).not.toBeNull()
  })
})

describe('track page date switching', () => {
  it('fits the map to the track bounds alone when the selected day has points', async () => {
    const today = localDate(0)
    const yesterday = localDate(-1)
    const farTrack: TrackPoint[] = [
      { lng: 114.2, lat: 22.75, time: `${yesterday} 09:00:00`, radius: 0, coordType: 0 },
      { lng: 114.26, lat: 22.8, time: `${yesterday} 10:00:00`, radius: 0, coordType: 0 },
    ]
    const fake = await mountTrack({
      track: (date) => Promise.resolve(date === today ? TRACK : farTrack),
    })
    await flush()
    expect(fake.calls.fits).toHaveLength(0)
    expect(fake.calls.bounds).toHaveLength(1)
    expect(fake.calls.bounds[0]).toEqual({
      southWest: [114.0605, 22.6475],
      northEast: [114.061, 22.648],
      avoid: [8, 40, 8, 8],
    })
    expect(fake.calls.zoomRanges).toEqual([[3, 24]])

    await confirmCalendarDate(yesterday)
    await flush()

    expect(fake.calls.bounds).toHaveLength(2)
    expect(fake.calls.bounds[1]).toEqual({
      southWest: [114.2, 22.75],
      northEast: [114.26, 22.8],
      avoid: [8, 40, 8, 8],
    })
    expect(fake.calls.fits).toHaveLength(0)
    expect(fake.calls.zoomRanges).toEqual([[3, 24]])
    expect(fake.calls.polylineCalls.at(-1)?.options.path).toEqual([
      [114.2, 22.75],
      [114.26, 22.8],
    ])
  })

  it('falls back to the markers on screen when the picked day has no track points', async () => {
    const today = localDate(0)
    const yesterday = localDate(-1)
    const fake = await mountTrack({
      track: (date) => Promise.resolve(date === today ? TRACK : []),
    })
    await flush()
    const fitsBefore = fake.calls.fits.length
    const boundsBefore = fake.calls.bounds.length

    await confirmCalendarDate(yesterday)
    await flush()

    expect(fake.calls.bounds.length).toBe(boundsBefore)
    expect(fake.calls.fits.length).toBeGreaterThan(fitsBefore)
    const deviceMarker = fake.calls.markers
      .filter((call) => call.title === 'Device location')
      .at(-1)
    expect(deviceMarker).toBeDefined()
    expect(fake.calls.fits.at(-1)).toContain(deviceMarker?.markerRef)
    const fitsAfterEmpty = fake.calls.fits.length

    await confirmCalendarDate(today)
    await flush()

    expect(fake.calls.bounds.length).toBe(boundsBefore + 1)
    expect(fake.calls.bounds.at(-1)).toEqual({
      southWest: [114.0605, 22.6475],
      northEast: [114.061, 22.648],
      avoid: [8, 40, 8, 8],
    })
    expect(fake.calls.fits.length).toBe(fitsAfterEmpty)
  })

  it('keeps the map mounted and shows no loading text while another date loads', async () => {
    const today = localDate(0)
    const yesterday = localDate(-1)
    let resolveTarget: (points: TrackPoint[]) => void = () => {}
    const fake = await mountTrackDay({
      track: (date) =>
        date === today
          ? Promise.resolve(TRACK)
          : new Promise<TrackPoint[]>((resolve) => {
              resolveTarget = resolve
            }),
    })
    const mapsAfterFirstDay = fake.calls.maps.length

    await confirmCalendarDate(yesterday)

    expect(apiMocks.getDeviceTrack).toHaveBeenLastCalledWith(1848581, yesterday)
    expect(mounted?.host.textContent).not.toContain('Loading…')
    expect(fake.calls.maps).toHaveLength(mapsAfterFirstDay)
    expect(panelEl()).not.toBeNull()
    expect(showToast).not.toHaveBeenCalled()

    resolveTarget(TRACK)
    await flush()
    await flush()

    expect(showToast).not.toHaveBeenCalled()
    expect(panelEl()?.textContent).not.toContain('Loading…')
  })

  it('shows the info toast when the picked date has no points', async () => {
    const today = localDate(0)
    const yesterday = localDate(-1)
    await mountTrack({
      track: (date) => Promise.resolve(date === today ? TRACK : []),
    })
    expect(showToast).not.toHaveBeenCalled()

    await confirmCalendarDate(yesterday)

    expect(showToast).toHaveBeenCalledWith('No track records', { type: 'info' })
    expect(mounted?.host.textContent).not.toContain('Loading…')
    expect(mounted?.host.querySelector('p.bottom-6')).toBeNull()
  })

  it('shows the info toast when today is empty on entry and again when re-confirmed', async () => {
    const today = localDate(0)
    await mountTrack({ track: () => Promise.resolve([]) })
    await flush()

    expect(showToast).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith('No track records', { type: 'info' })

    await confirmCalendarDate(today)

    expect(showToast).toHaveBeenCalledTimes(2)
    expect(showToast).toHaveBeenLastCalledWith('No track records', { type: 'info' })
  })
})
