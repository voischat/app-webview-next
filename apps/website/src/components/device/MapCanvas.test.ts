// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp, h, nextTick, shallowRef, watch } from 'vue'
import { createI18n } from 'vue-i18n'
import {
  createFakeAmap,
  type FakeAmapCalls,
  type MarkerCall,
  type PolylineCall,
} from '~/test/fake-amap'
import type { AMapApi, AMapClickEvent, AMapMassData, AMapPoint } from '~/composables/useAMap'
import {
  MAX_RADIUS,
  MIN_RADIUS,
  useFenceEditor,
  type FenceEditor,
} from '~/composables/useFenceEditor'
import type { DeviceFence } from '~/api/device'
import { boundsOf, circleBounds, distanceMeters } from '~/utils/geo/coords'
import { circleFocus } from '~/utils/geo/map-focus'
import type { MapFocus } from '~/utils/geo/map-focus'
import type { TrackMapPoint } from '~/utils/geo/track'
import { MAX_NAME_LENGTH } from '~/utils/field-schema'
import MapCanvas from './MapCanvas.vue'

const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return { useAMap: () => ({ ...useAMap(), loadAMap: loadAMapMock }) }
})

const editorApiMocks = vi.hoisted(() => ({
  getDeviceFence: vi.fn(),
  setDeviceFence: vi.fn(),
  deleteDeviceFence: vi.fn(),
  getDeviceRealtimeLocation: vi.fn(),
}))

vi.mock('~/api/device', () => editorApiMocks)

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }),
}))

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        device: {
          deviceLocation: 'Device location',
          myLocation: 'My location',
          mapUnavailable: 'Map unavailable',
          fenceCenter: 'Fence centre',
          fenceRadius: 'Fence radius',
          fenceRadiusValue: '{n} m',
          fenceLongPressHint: 'Long press to set the fence',
          fenceNameTapPrompt: 'Tap to enter name',
        },
      },
    },
  })
}

const track: TrackMapPoint[] = [
  {
    lng: 116.39,
    lat: 39.9,
    rawLng: 116.39,
    rawLat: 39.9,
    radius: 0,
    coordType: 0,
    time: '2026-11-16 08:35:12',
  },
  {
    lng: 116.4,
    lat: 39.91,
    rawLng: 116.4,
    rawLat: 39.91,
    radius: 0,
    coordType: 0,
    time: '2026-11-16 09:12:45',
  },
]

function sharedPoint(lng: number, lat: number, time: string): TrackMapPoint {
  return { lng, lat, rawLng: lng, rawLat: lat, radius: 0, coordType: 0, time }
}

const SHARED: TrackMapPoint[] = [
  sharedPoint(116.39, 39.9, '2026-12-08 10:00:00'),
  sharedPoint(116.41, 39.92, ''),
]

const SHARED_POSITIONS = new Set(SHARED.map((point) => `${point.lng},${point.lat}`))

const FENCE: DeviceFence = { id: 7, name: 'Home', lng: 116.4, lat: 39.91, radius: 300 }

function pointFocus(lng: number, lat: number): MapFocus {
  return { kind: 'point', point: { lng, lat } }
}

function circleFocusAt(lng: number, lat: number, radius: number): MapFocus {
  return circleFocus({ lng, lat, radius })
}

function fenceCircleFocus(): MapFocus {
  return circleFocusAt(FENCE.lng, FENCE.lat, FENCE.radius)
}

function circleBoundsCall(lng: number, lat: number, radius: number, avoid: number[]) {
  const [west, south, east, north] = circleBounds({ lng, lat, radius })
  return { southWest: [west, south], northEast: [east, north], avoid }
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

const originalRequestAnimationFrame = globalThis.requestAnimationFrame
const originalCancelAnimationFrame = globalThis.cancelAnimationFrame
const flowFrames = new Map<number, FrameRequestCallback>()
let nextFlowFrameId = 0

beforeEach(() => {
  flowFrames.clear()
  nextFlowFrameId = 0
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback): number => {
    nextFlowFrameId += 1
    flowFrames.set(nextFlowFrameId, callback)
    return nextFlowFrameId
  }
  globalThis.cancelAnimationFrame = (handle: number): void => {
    flowFrames.delete(handle)
  }
})

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  loadAMapMock.mockReset()
  for (const mock of Object.values(editorApiMocks)) mock.mockReset()
  vi.restoreAllMocks()
  window.localStorage.removeItem('fence-conn-style')
  window.localStorage.removeItem('fence-map-scheme')
  globalThis.requestAnimationFrame = originalRequestAnimationFrame
  globalThis.cancelAnimationFrame = originalCancelAnimationFrame
})

function stubReducedMotion(matches: boolean): void {
  // SAFETY: the component reads only matches from the media query list.
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    media: '(prefers-reduced-motion: reduce)',
    matches,
  } as MediaQueryList)
}

function spyMapCamera(amap: AMapApi) {
  const mapProto = amap.Map.prototype
  return {
    setZoomAndCenter: vi.spyOn(mapProto, 'setZoomAndCenter'),
    setBounds: vi.spyOn(mapProto, 'setBounds'),
    setCenter: vi.spyOn(mapProto, 'setCenter'),
  }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountMapCanvas(initial: {
  marker?: AMapPoint | null
  markerAvatar?: string | null
  markerName?: string
  me?: AMapPoint | null
  track?: TrackMapPoint[]
  points?: TrackMapPoint[]
  fence?: DeviceFence | null
  fenceFrom?: (AMapPoint & { radius?: number }) | null
  selectedPointIndex?: number | null
  selectedTrackIndex?: number | null
  center?: AMapPoint
  focus?: MapFocus | null
  editing?: boolean
  bottomInset?: number
}) {
  const marker = shallowRef<AMapPoint | null>(initial.marker ?? null)
  const markerAvatar = shallowRef<string | null>(initial.markerAvatar ?? null)
  const markerName = shallowRef<string | undefined>(initial.markerName)
  const focus = shallowRef<MapFocus | null>(initial.focus ?? null)
  const me = shallowRef<AMapPoint | null>(initial.me ?? null)
  const trackPoints = shallowRef<TrackMapPoint[]>(initial.track ?? [])
  const points = shallowRef<TrackMapPoint[] | undefined>(initial.points)
  const fence = shallowRef<DeviceFence | null>(initial.fence ?? null)
  const fenceFrom = shallowRef<(AMapPoint & { radius?: number }) | null>(initial.fenceFrom ?? null)
  const selectedPointIndex = shallowRef<number | null>(initial.selectedPointIndex ?? null)
  const selectedTrackIndex = shallowRef<number | null>(initial.selectedTrackIndex ?? null)
  const bottomInset = shallowRef(initial.bottomInset ?? 0)
  const editing = shallowRef(initial.editing ?? false)
  const selected: number[] = []
  const meClicks: number[] = []
  const myLocationClicks: number[] = []
  const fenceClicks: number[] = []
  const oldFenceClicks: number[] = []
  const deviceClicks: number[] = []
  const trackSelections: number[] = []
  const picks: AMapPoint[] = []
  const interactions: number[] = []
  const center = shallowRef<AMapPoint>(initial.center ?? { lng: 116.39, lat: 39.9 })
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(MapCanvas, {
        center: center.value,
        marker: marker.value,
        markerAvatar: markerAvatar.value,
        markerName: markerName.value,
        me: me.value,
        track: trackPoints.value,
        points: points.value,
        fence: fence.value,
        fenceFrom: fenceFrom.value,
        selectedPointIndex: selectedPointIndex.value,
        selectedTrackIndex: selectedTrackIndex.value,
        focus: focus.value,
        editing: editing.value,
        bottomInset: bottomInset.value,
        onSelectPoint: (index: number) => selected.push(index),
        onSelectTrackPoint: (index: number) => trackSelections.push(index),
        onMeMarkerClick: () => meClicks.push(0),
        onMyLocationClick: () => myLocationClicks.push(0),
        onDeviceMarkerClick: () => deviceClicks.push(0),
        onFenceClick: () => fenceClicks.push(0),
        onOldFenceClick: () => oldFenceClicks.push(0),
        onPick: (point: AMapPoint) => picks.push(point),
        onMapInteraction: () => interactions.push(0),
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return {
    me,
    marker,
    markerAvatar,
    markerName,
    trackPoints,
    points,
    selectedPointIndex,
    selectedTrackIndex,
    selected,
    meClicks,
    myLocationClicks,
    fenceClicks,
    oldFenceClicks,
    deviceClicks,
    trackSelections,
    picks,
    interactions,
    center,
    focus,
    fence,
    fenceFrom,
    bottomInset,
    editing,
  }
}

describe('MapCanvas me marker', () => {
  it('creates the me marker at the fix position when a fix arrives', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountMapCanvas({ me: null, track })
    await flush()

    expect(meMarkerCalls(fake.calls)).toHaveLength(0)

    me.value = { lng: 121.47, lat: 31.23 }
    await flush()
    await nextTick()

    const markers = meMarkerCalls(fake.calls)
    expect(markers).toHaveLength(1)
    expect(markers[0]?.position).toEqual([121.47, 31.23])
  })

  it('repositions the me marker in place on later fixes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    const meMarker = meMarkerCalls(fake.calls)[0]
    expect(meMarker).toBeDefined()

    const markersBefore = fake.calls.markers.length
    const addsBefore = fake.calls.adds.length
    const circlesBefore = fake.calls.circles
    const polylinesBefore = fake.calls.polylines

    me.value = { lng: 121.48, lat: 31.24 }
    await flush()
    await nextTick()

    expect(meMarker?.setPosition).toEqual([[121.48, 31.24]])
    expect(fake.calls.markers).toHaveLength(markersBefore)
    expect(fake.calls.adds).toHaveLength(addsBefore)
    expect(fake.calls.circles).toBe(circlesBefore)
    expect(fake.calls.polylines).toBe(polylinesBefore)
  })

  it('keeps the me marker alive through a track redraw', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { trackPoints } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    const meMarker = meMarkerCalls(fake.calls)[0]
    expect(meMarker).toBeDefined()

    const polylinesBefore = fake.calls.polylines
    expect(polylinesBefore).toBeGreaterThan(0)

    trackPoints.value = [...track, track[1]!]
    await flush()
    await nextTick()

    expect(fake.calls.polylines).toBeGreaterThan(polylinesBefore)
    expect(fake.calls.removes.flat()).not.toContain(meMarker?.markerRef)
    expect(meMarkerCalls(fake.calls)).toHaveLength(1)
  })

  it('removes the me marker when the fix goes away', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    const meMarker = meMarkerCalls(fake.calls)[0]

    me.value = null
    await flush()
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(meMarker?.markerRef)
  })

  it('lets map clicks through the me marker so the editor can pick anywhere', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track, editing: true })
    await flush()

    const marker = meMarkerCalls(fake.calls)[0]
    expect(marker?.bubble).toBe(true)
    expect(marker?.clickHandlers).toHaveLength(0)
  })

  it('opens the me subject when the viewer taps the dot', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { meClicks } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    const marker = meMarkerCalls(fake.calls)[0]
    expect(marker?.bubble).toBe(false)
    marker?.clickHandlers[0]?.()

    expect(meClicks).toHaveLength(1)
  })
})

describe('MapCanvas my-location button', () => {
  it('centres a present fix and emits my-location-click on button click', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { myLocationClicks } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()
    const centresBefore = fake.calls.setCenters.length

    active!.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()

    expect(fake.calls.setCenters).toHaveLength(centresBefore + 1)
    expect(fake.calls.setCenters.at(-1)).toEqual([121.47, 31.23])
    expect(myLocationClicks).toHaveLength(1)
  })

  it('still emits my-location-click without a fix', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { myLocationClicks } = mountMapCanvas({ track })
    await flush()
    const centresBefore = fake.calls.setCenters.length

    active!.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()

    expect(fake.calls.setCenters).toHaveLength(centresBefore)
    expect(myLocationClicks).toHaveLength(1)
  })

  it('gives the location and zoom controls press feedback', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()

    const controls = ['My location', '+', '-'].map((label) =>
      active!.host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`),
    )
    for (const control of controls) {
      expect(control).not.toBeNull()
      const tokens = (control?.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
      expect(tokens).toContain('press')
      expect(tokens).not.toContain('transition-transform')
      expect(tokens).not.toContain('motion-reduce:transition-none')
    }
  })
})

describe('MapCanvas reduced-motion camera', () => {
  const TWO_POINTS = [
    { lng: 116.39, lat: 39.9 },
    { lng: 116.41, lat: 39.92 },
  ]

  it('moves the camera instantly when reduced motion is preferred', async () => {
    stubReducedMotion(true)
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const camera = spyMapCamera(fake.amap)
    const { focus } = mountMapCanvas({ me: { lng: 116.4, lat: 39.91 } })
    await flush()

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    expect(camera.setZoomAndCenter.mock.calls.at(-1)?.[2]).toBe(true)

    focus.value = { kind: 'points', points: TWO_POINTS }
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(1)
    expect(camera.setBounds.mock.calls.at(-1)?.[1]).toBe(true)

    active!.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()

    expect(fake.calls.setCenters.at(-1)).toEqual([116.4, 39.91])
    expect(camera.setCenter.mock.calls.at(-1)?.[1]).toBe(true)
  })

  it('keeps the animated camera when reduced motion is not preferred', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const camera = spyMapCamera(fake.amap)
    const { focus } = mountMapCanvas({ me: { lng: 116.4, lat: 39.91 } })
    await flush()

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    expect(camera.setZoomAndCenter.mock.calls.at(-1)?.[2]).toBe(false)

    focus.value = { kind: 'points', points: TWO_POINTS }
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(1)
    expect(camera.setBounds.mock.calls.at(-1)?.[1]).toBe(false)

    active!.host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')?.click()

    expect(fake.calls.setCenters.at(-1)).toEqual([116.4, 39.91])
    expect(camera.setCenter.mock.calls.at(-1)?.[1]).toBe(false)
  })
})

describe('MapCanvas device marker', () => {
  it('draws the ring and avatar without the bearing arrow when the fix has no speed', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ marker: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    const deviceMarker = deviceMarkerCalls(fake.calls)[0]
    expect(deviceMarker).toBeDefined()
    const content = deviceMarker?.content
    expect(content).toBeInstanceOf(HTMLElement)
    const srcs =
      content instanceof HTMLElement
        ? [...content.querySelectorAll('img')].map((image) => image.getAttribute('src') ?? '')
        : []
    expect(srcs.filter((src) => src.includes('icon_user_share_location_circle'))).toHaveLength(1)
    expect(srcs.filter((src) => src.includes('icon_user_share_location_bearing'))).toHaveLength(0)
  })

  it('renders the first emoji of the marker name whole in the fallback avatar', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ marker: { lng: 121.47, lat: 31.23 }, markerName: '🦊 Fox' })
    await flush()

    const content = markerElement(deviceMarkerCalls(fake.calls)[0])
    expect(content.querySelector('span span')?.textContent).toBe('🦊')
  })

  it('falls back to a question mark without a marker name', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ marker: { lng: 121.47, lat: 31.23 }, markerName: '   ' })
    await flush()

    const content = markerElement(deviceMarkerCalls(fake.calls)[0])
    expect(content.querySelector('span span')?.textContent).toBe('?')
  })
})

describe('MapCanvas device marker sync', () => {
  it('moves the device marker in place on later fixes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { marker } = mountMapCanvas({ marker: { lng: 121.47, lat: 31.23 } })
    await flush()

    const deviceMarker = deviceMarkerCalls(fake.calls)[0]
    expect(deviceMarker).toBeDefined()
    const markersBefore = fake.calls.markers.length

    marker.value = { lng: 121.48, lat: 31.24 }
    await flush()
    await nextTick()

    expect(deviceMarker?.setPosition).toEqual([[121.48, 31.24]])
    expect(fake.calls.markers).toHaveLength(markersBefore)
    expect(fake.calls.removes.flat()).not.toContain(deviceMarker?.markerRef)
  })

  it('keeps the device marker alive when only the avatar changes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { markerAvatar } = mountMapCanvas({
      marker: { lng: 121.47, lat: 31.23 },
      markerAvatar: 'https://example.com/before.png',
      markerName: 'Ada',
    })
    await flush()

    const deviceMarker = deviceMarkerCalls(fake.calls)[0]
    expect(deviceMarker).toBeDefined()
    const markersBefore = fake.calls.markers.length

    markerAvatar.value = 'https://example.com/after.png'
    await flush()
    await nextTick()

    expect(deviceMarker?.contents).toHaveLength(1)
    const content = deviceMarker?.contents[0]
    expect(content).toBeInstanceOf(HTMLElement)
    if (content instanceof HTMLElement) {
      const srcs = [...content.querySelectorAll('img')].map(
        (image) => image.getAttribute('src') ?? '',
      )
      expect(srcs.some((src) => src.includes('after.png'))).toBe(true)
    }
    expect(fake.calls.markers).toHaveLength(markersBefore)
    expect(fake.calls.removes.flat()).not.toContain(deviceMarker?.markerRef)
  })

  it('full redraw when the device marker appears', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { marker } = mountMapCanvas({ marker: null, track })
    await flush()
    expect(deviceMarkerCalls(fake.calls)).toHaveLength(0)
    const fitsBefore = fake.calls.fits.length
    expect(fitsBefore).toBeGreaterThan(0)

    marker.value = { lng: 121.48, lat: 31.24 }
    await flush()
    await nextTick()

    expect(deviceMarkerCalls(fake.calls)).toHaveLength(1)
    expect(fake.calls.fits.length).toBeGreaterThan(fitsBefore)
  })

  it('removes the device marker when the fix goes away', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { marker } = mountMapCanvas({ marker: { lng: 121.47, lat: 31.23 } })
    await flush()

    const deviceMarker = deviceMarkerCalls(fake.calls)[0]
    expect(deviceMarker).toBeDefined()

    marker.value = null
    await flush()
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(deviceMarker?.markerRef)
    expect(deviceMarkerCalls(fake.calls)).toHaveLength(1)
  })
})

describe('MapCanvas shared points', () => {
  it('draws each point as a pin without a connecting line', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ points: SHARED })
    await flush()

    const pins = sharedPinCalls(fake.calls)
    expect(pins).toHaveLength(2)
    expect(pins[0]?.title).toBe('2026-12-08 10:00:00')
    expect(pins[0]?.position).toEqual([116.39, 39.9])
    expect(pins[1]?.position).toEqual([116.41, 39.92])
    expect(fake.calls.polylines).toBe(0)
    expect(pins[0]?.zIndex).toBe(110)
  })

  it('emits select-point with the tapped pin index', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { selected } = mountMapCanvas({ points: SHARED })
    await flush()

    sharedPinCalls(fake.calls)[1]?.clickHandlers[0]?.()

    expect(selected).toEqual([1])
  })

  it('fits the points alone when there is no fence', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ points: SHARED })
    await flush()

    expect(fake.calls.fits).toHaveLength(1)
    expect(fake.calls.fits[0]).toHaveLength(2)
    expect(fake.calls.fitAvoids[0]).toEqual([80, 120, 80, 104])
  })

  it('keeps the viewer clearance for a fence with no pins', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE })
    await flush()

    expect(fake.calls.fits).toHaveLength(1)
    expect(fake.calls.fitAvoids[0]).toEqual([80, 120, 80, 80])
  })

  it('fits the fence and the points together', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ points: SHARED, fence: FENCE })
    await flush()

    expect(fake.calls.fits).toHaveLength(1)
    expect(fake.calls.fits[0]).toHaveLength(3)
  })

  it('raises the selected point and lowers the previous one', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { selectedPointIndex } = mountMapCanvas({ points: SHARED })
    await flush()
    const pins = sharedPinCalls(fake.calls)

    selectedPointIndex.value = 1
    await nextTick()

    expect(pins[1]?.zIndexes).toEqual([120])
    expect(pins[0]?.zIndexes).toEqual([])

    selectedPointIndex.value = 0
    await nextTick()

    expect(pins[0]?.zIndexes).toEqual([120])
    expect(pins[1]?.zIndexes).toEqual([120, 110])
  })

  it('does not refit when a later redraw changes the centre', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { center } = mountMapCanvas({ points: SHARED })
    await flush()
    const fits = fake.calls.fits.length
    expect(fits).toBeGreaterThan(0)

    center.value = { lng: 116.5, lat: 39.95 }
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(fits)
  })

  it('does not refit when an equal point list arrives in a new array', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { points } = mountMapCanvas({ points: SHARED })
    await flush()
    const fits = fake.calls.fits.length
    expect(fits).toBeGreaterThan(0)

    points.value = SHARED.map((point) => ({ ...point }))
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(fits)
  })
})

describe('MapCanvas track layer', () => {
  function manyPoints(count: number): TrackMapPoint[] {
    return Array.from({ length: count }, (_, index) => ({
      lng: 114.0668 + index * 0.00002,
      lat: 22.6305 + index * 0.00001,
      rawLng: 114.0668 + index * 0.00002,
      rawLat: 22.6305 + index * 0.00001,
      radius: 0,
      coordType: 0,
      time: `2026-11-16 08:00:${String(index % 60).padStart(2, '0')}`,
    }))
  }

  it('draws every track point through one mass-marks layer', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ track: manyPoints(6000) })
    await flush()

    expect(fake.calls.massMarks).toHaveLength(1)
    const layer = fake.calls.massMarks[0]!
    expect(layer.attached).toBe(true)
    expect(layer.data).toHaveLength(6000)
    expect(layer.data[5999]?.index).toBe(5999)
    expect(layer.data[5999]?.lnglat).toEqual([114.18678, 22.69049])
    expect(fake.calls.markers).toHaveLength(0)
    expect(fake.calls.polylines).toBe(1)
  })

  it('draws track dots as markers when the map renders without WebGL', async () => {
    const fake = createFakeAmap(false)
    loadAMapMock.mockResolvedValue(fake.amap)
    const { trackSelections } = mountMapCanvas({ track })
    await flush()

    expect(fake.calls.massMarks).toHaveLength(0)
    const dots = fake.calls.markers.filter(
      (marker) => marker.title === track[0]!.time || marker.title === track[1]!.time,
    )
    expect(dots).toHaveLength(track.length)
    expect(dots[0]?.position).toEqual([116.39, 39.9])
    expect(dots[1]?.position).toEqual([116.4, 39.91])
    dots[1]?.clickHandlers[0]?.()
    expect(trackSelections).toEqual([1])
  })

  it('opens the tapped mass-marks item by its index', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { trackSelections } = mountMapCanvas({ track })
    await flush()

    fake.calls.massMarks[0]?.clickHandlers[0]?.({
      originEvent: new Event('mouseup', { cancelable: true }),
      data: { lnglat: [116.4, 39.91], style: 0, index: 1 },
    })

    expect(trackSelections).toEqual([1])
  })

  it('fits a one-point track through its selected marker', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ track: [track[0]!], selectedTrackIndex: 0 })
    await flush()

    const marker = fake.calls.markers.find((call) => call.title === track[0]!.time)
    expect(marker).toBeDefined()
    expect(fake.calls.fits[0]).toContain(marker?.markerRef)
    expect(fake.calls.fitAvoids[0]).toEqual([80, 120, 80, 104])
  })

  it('keeps the selected point as its own marker and moves it with the selection', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { selectedTrackIndex } = mountMapCanvas({ track, selectedTrackIndex: 1 })
    await flush()

    const first = fake.calls.markers.find((marker) => marker.title === track[1]!.time)
    expect(first).toBeDefined()
    expect(first?.content).toContain('data-track-index="1"')

    selectedTrackIndex.value = 0
    await nextTick()

    const second = fake.calls.markers.find((marker) => marker.title === track[0]!.time)
    expect(second).toBeDefined()
    expect(second?.content).toContain('data-track-index="0"')
    expect(fake.calls.removes.flat()).toContain(first?.markerRef)

    selectedTrackIndex.value = null
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(second?.markerRef)
  })
})

describe('MapCanvas focus', () => {
  it('zooms a single point to street level and lifts it above the bottom inset', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([121.47, 31.23])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-150)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
  })

  it('keeps a zoom that is already closer than street level', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()
    const map = fake.calls.maps.at(-1)
    map?.setZoomAndCenter(18, [121.47, 31.23])
    fake.calls.zoomCenters.length = 0

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(18)
  })

  it('lands the point at the lift after zooming in from a further view', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()
    const map = fake.calls.maps.at(-1)
    map?.setZoomAndCenter(13, [121.47, 31.23])
    fake.calls.zoomCenters.length = 0

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([121.47, 31.23])
    expect(pixel?.getY()).toBeCloseTo(-150)
  })

  it('lands a focused point above the bottom inset', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 240 })
    await flush()

    focus.value = pointFocus(121.47, 31.23)
    await flush()
    await nextTick()

    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([121.47, 31.23])
    expect(pixel?.getX()).toBeCloseTo(0)
    expect(pixel?.getY()).toBeCloseTo(-120)
  })

  it('fits several points inside the band above the sheet and lets AMap pick the zoom', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()
    const points = [
      { lng: 116.39, lat: 39.9 },
      { lng: 116.41, lat: 39.92 },
    ]
    const [west, south, east, north] = boundsOf(points)

    focus.value = { kind: 'points', points }
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toEqual([
      { southWest: [west, south], northEast: [east, north], avoid: [40, 312, 40, 40] },
    ])
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('treats a set on one spot as a single point', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()

    focus.value = {
      kind: 'points',
      points: [
        { lng: 121.47, lat: 31.23 },
        { lng: 121.47, lat: 31.23 },
      ],
    }
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(0)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([121.47, 31.23])
    expect(pixel?.getY()).toBeCloseTo(-150)
  })

  it('does nothing for an empty set', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null })
    await flush()
    const centres = fake.calls.setCenters.length

    focus.value = { kind: 'points', points: [] }
    await flush()
    await nextTick()

    expect(fake.calls.setCenters).toHaveLength(centres)
    expect(fake.calls.zoomCenters).toHaveLength(0)
    expect(fake.calls.bounds).toHaveLength(0)
  })

  it('fits a circle inside the band above the sheet', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()

    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 312, 40, 40]),
    )
    expect(fake.calls.zoomCenters).toHaveLength(0)
  })

  it('refits the full circle after the map was zoomed in', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()
    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()
    const map = fake.calls.maps.at(-1)
    map?.setZoomAndCenter(19, [FENCE.lng, FENCE.lat])

    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(2)
    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 312, 40, 40]),
    )
  })

  it('falls back to a point focus for a zero radius circle', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({ focus: null, bottomInset: 300 })
    await flush()

    focus.value = circleFocusAt(121.47, 31.23, 0)
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(0)
    expect(fake.calls.zoomCenters.at(-1)?.zoom).toBe(16)
    const pixel = fake.calls.maps.at(-1)?.lngLatToContainer([121.47, 31.23])
    expect(pixel?.getY()).toBeCloseTo(-150)
  })
})

describe('MapCanvas viewer entry fit', () => {
  const NEAR_ME = { lng: 116.405, lat: 39.915 }
  const FAR_ME = { lng: 121.47, lat: 31.23 }
  const DEVICE = { lng: 116.4, lat: 39.91 }

  function mountFullEntry(me: AMapPoint | null) {
    return mountMapCanvas({
      marker: DEVICE,
      points: SHARED,
      fence: FENCE,
      track,
      me,
    })
  }

  it('fits the fence, device, shared, track and a near me together', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountFullEntry(NEAR_ME)
    await flush()

    expect(fake.calls.fits).toHaveLength(1)
    expect(fake.calls.fits[0]).toHaveLength(6)
    expect(fake.calls.fitAvoids[0]).toEqual([80, 120, 80, 104])
  })

  it('leaves a far me out and never refits on later far fixes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountFullEntry(FAR_ME)
    await flush()

    expect(fake.calls.fits[0]).toHaveLength(5)

    me.value = { lng: 121.48, lat: 31.24 }
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(1)
  })

  it('refits exactly once with a near fix that lands after the entry fit', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountFullEntry(null)
    await flush()

    expect(fake.calls.fits).toHaveLength(1)
    expect(fake.calls.fits[0]).toHaveLength(5)

    me.value = NEAR_ME
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(2)
    expect(fake.calls.fits[1]).toHaveLength(6)

    me.value = { lng: 116.406, lat: 39.916 }
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(2)
  })

  it('does not refit when the device marker moves after the entry fit', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { marker } = mountMapCanvas({ marker: DEVICE, points: SHARED })
    await flush()
    expect(fake.calls.fits).toHaveLength(1)

    marker.value = { lng: 116.405, lat: 39.915 }
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(1)
  })

  it('refits exactly once when the device marker appears after the entry fit', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { marker } = mountMapCanvas({ marker: null, points: SHARED })
    await flush()
    expect(fake.calls.fits).toHaveLength(1)

    marker.value = DEVICE
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(2)
    expect(fake.calls.fits[1]).toHaveLength(3)

    marker.value = { lng: 116.405, lat: 39.915 }
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(2)
  })
})

describe('MapCanvas viewer taps', () => {
  it('reports a map tap and a drag as map interaction in the viewer', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { interactions } = mountMapCanvas({})
    await flush()

    fake.calls.mapHandlers.click?.[0]?.()
    fake.calls.mapHandlers.dragstart?.[0]?.()

    expect(interactions).toHaveLength(2)
  })

  it('opens the fence subject when the viewer taps the circle', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fenceClicks } = mountMapCanvas({ fence: FENCE })
    await flush()

    const circle = fake.calls.circleCalls[0]
    circle?.clickHandlers[0]?.()

    expect(circle?.options.bubble).toBeFalsy()
    expect(fenceClicks).toHaveLength(1)
  })

  it('leaves the fence circle to the editor picker', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    expect(fake.calls.circleCalls[0]?.options.bubble).toBe(true)
    expect(fake.calls.circleCalls[0]?.clickHandlers).toHaveLength(0)
  })

  it('draws the named centre marker and opens the fence subject when the viewer taps it', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fenceClicks } = mountMapCanvas({ fence: FENCE })
    await flush()

    const centre = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    expect(centre?.position).toEqual([FENCE.lng, FENCE.lat])
    expect(centre?.bubble).toBe(false)
    expect(markerElement(centre).textContent).toBe('Home')
    expect(centre?.clickHandlers).toHaveLength(1)

    centre?.clickHandlers[0]?.({ originEvent: new Event('mouseup', { cancelable: true }) })
    expect(fenceClicks).toHaveLength(1)
  })

  it('draws the fallback centre pin in the viewer when the fence has no name', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: { ...FENCE, name: '   ' } })
    await flush()

    const centre = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    const content = markerElement(centre)
    expect(content.tagName).toBe('IMG')
    expect(content.querySelector('span')).toBeNull()
  })

  it('leaves the fence centre marker to the editor picker', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    const centre = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    expect(centre?.bubble).toBe(true)
    expect(centre?.clickHandlers).toHaveLength(0)
  })
})

describe('MapCanvas editor fit band', () => {
  it('fits the focused circle into the editor band above the sheet', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, focus: fenceCircleFocus(), editing: true, bottomInset: 320 })
    await flush()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 332, 40, 40]),
    )
  })

  it('never shrinks the bottom avoid below 40 on a short band', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, focus: fenceCircleFocus(), editing: true, bottomInset: 12 })
    await flush()

    expect(fake.calls.bounds.at(-1)?.avoid).toEqual([40, 40, 40, 40])
  })

  it('refits with the new avoid when the inset changes after the entry fit', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { bottomInset } = mountMapCanvas({
      fence: FENCE,
      focus: fenceCircleFocus(),
      editing: true,
      bottomInset: 320,
    })
    await flush()
    const bounds = fake.calls.bounds.length
    expect(bounds).toBe(1)

    bottomInset.value = 200
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(bounds + 1)
    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 212, 40, 40]),
    )
  })

  it('leaves the viewer fit alone when the inset changes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { bottomInset } = mountMapCanvas({ fence: FENCE, bottomInset: 200 })
    await flush()
    const fits = fake.calls.fits.length

    bottomInset.value = 320
    await nextTick()

    expect(fake.calls.fits).toHaveLength(fits)
  })

  it('refits when a new focus object arrives', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({
      fence: FENCE,
      focus: fenceCircleFocus(),
      editing: true,
      bottomInset: 320,
    })
    await flush()

    focus.value = circleFocusAt(116.42, 39.93, 200)
    await flush()
    await nextTick()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(116.42, 39.93, 200, [40, 332, 40, 40]),
    )
  })

  it('leaves the camera to the fit when the picked centre changes after entry', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { center } = mountMapCanvas({
      fence: FENCE,
      focus: fenceCircleFocus(),
      editing: true,
      bottomInset: 320,
    })
    await flush()
    const centres = fake.calls.setCenters.length

    center.value = { lng: 116.42, lat: 39.93 }
    await nextTick()

    expect(fake.calls.setCenters).toHaveLength(centres)
  })
})

describe('MapCanvas editing mode', () => {
  it('draws the device marker and the named centre pin together while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ marker: { lng: 116.4, lat: 39.91 }, fence: FENCE, editing: true })
    await flush()

    const device = deviceMarkerCalls(fake.calls)[0]
    expect(device).toBeDefined()
    expect(device?.clickHandlers).toHaveLength(1)
    const centrePin = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    expect(centrePin?.bubble).toBe(true)
    expect(markerElement(centrePin).textContent).toBe('Home')
  })

  it('emits the press point on a long press while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()
    const container = mapContainer()
    const expected = pickAt(fake.calls, 100, 100)

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      vi.advanceTimersByTime(549)
      expect(picks).toEqual([])
      vi.advanceTimersByTime(1)
      expect(picks).toEqual([expected])
    } finally {
      vi.useRealTimers()
    }
  })

  it('reports map taps and drags while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { interactions } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    fake.calls.mapHandlers.click?.[0]?.()
    fake.calls.mapHandlers.dragstart?.[0]?.()

    expect(interactions).toHaveLength(2)
  })

  it('fits a focused circle into the editor band with the passed inset', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, focus: fenceCircleFocus(), editing: true, bottomInset: 320 })
    await flush()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 332, 40, 40]),
    )
  })

  it('refits with the new avoid when the inset changes while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { bottomInset } = mountMapCanvas({
      fence: FENCE,
      focus: fenceCircleFocus(),
      editing: true,
      bottomInset: 320,
    })
    await flush()
    const bounds = fake.calls.bounds.length
    expect(bounds).toBe(1)

    bottomInset.value = 200
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(bounds + 1)
    expect(fake.calls.bounds.at(-1)?.avoid).toEqual([40, 212, 40, 40])
  })

  it('enters editing on the same map when editing turns on', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing, focus, picks } = mountMapCanvas({
      marker: { lng: 116.4, lat: 39.91 },
      me: { lng: 116.405, lat: 39.915 },
      fence: FENCE,
      bottomInset: 320,
    })
    await flush()
    const container = mapContainer()
    container.classList.add('amap-container')
    expect(fake.calls.maps).toHaveLength(1)
    expect(container.classList.contains('map-picker-surface')).toBe(false)

    editing.value = true
    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()

    expect(fake.calls.maps).toHaveLength(1)
    expect(fake.calls.destroys).toBe(0)
    expect(container.classList.contains('amap-container')).toBe(true)
    expect(container.classList.contains('map-picker-surface')).toBe(true)
    const centrePin = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    expect(markerElement(centrePin).textContent).toBe('Home')
    const circle = fake.calls.circleCalls.at(-1)
    expect(circle?.options.bubble).toBe(true)
    expect(circle?.clickHandlers).toHaveLength(0)
    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 332, 40, 40]),
    )
    const me = meMarkerCalls(fake.calls).at(-1)
    expect(me?.bubble).toBe(true)
    expect(me?.clickHandlers).toHaveLength(0)

    const expected = pickAt(fake.calls, 100, 100)
    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      vi.advanceTimersByTime(550)
      expect(picks).toEqual([expected])
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns to the viewer on the same map when editing turns off', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing, picks, fenceClicks } = mountMapCanvas({
      marker: { lng: 116.4, lat: 39.91 },
      me: { lng: 116.405, lat: 39.915 },
      fence: FENCE,
      editing: true,
      bottomInset: 320,
    })
    await flush()
    const container = mapContainer()
    const centrePin = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    expect(centrePin).toBeDefined()

    editing.value = false
    await flush()
    await nextTick()

    expect(fake.calls.maps).toHaveLength(1)
    expect(fake.calls.destroys).toBe(0)
    expect(container.classList.contains('map-picker-surface')).toBe(false)
    expect(fake.calls.removes.flat()).toContain(centrePin?.markerRef)
    const viewerPin = fake.calls.markers.filter((marker) => marker.title === 'Fence centre').at(-1)
    expect(viewerPin).not.toBe(centrePin)
    expect(viewerPin?.bubble).toBe(false)
    expect(markerElement(viewerPin).textContent).toBe('Home')
    const circle = fake.calls.circleCalls.at(-1)
    expect(circle?.options.bubble).toBeFalsy()
    expect(circle?.clickHandlers).toHaveLength(1)
    circle?.clickHandlers[0]?.({ originEvent: new Event('mouseup', { cancelable: true }) })
    viewerPin?.clickHandlers[0]?.({ originEvent: new Event('mouseup', { cancelable: true }) })
    expect(fenceClicks).toHaveLength(2)
    expect(fake.calls.fitAvoids.at(-1)).toEqual([80, 120, 80, 104])
    expect(fake.calls.fitImmediate.at(-1)).toBe(false)
    expect(fake.calls.fits.at(-1)).toHaveLength(3)
    const me = meMarkerCalls(fake.calls).at(-1)
    expect(me?.bubble).toBe(false)
    expect(me?.clickHandlers).toHaveLength(1)

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      vi.advanceTimersByTime(120)
      clickMap(window, 'mouseup', 100, 100)
      await nextTick()
      expect(picks).toEqual([])
      expect(active!.host.querySelector('[role="status"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not run the viewer auto-fit when editing turns off with a focus still present', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing } = mountMapCanvas({
      marker: { lng: 116.4, lat: 39.91 },
      me: { lng: 116.405, lat: 39.915 },
      fence: FENCE,
      focus: fenceCircleFocus(),
      editing: true,
      bottomInset: 320,
    })
    await flush()
    const fits = fake.calls.fits.length
    const bounds = fake.calls.bounds.length
    expect(bounds).toBe(1)

    editing.value = false
    await flush()
    await nextTick()

    expect(fake.calls.fits).toHaveLength(fits)
    expect(fake.calls.bounds).toHaveLength(bounds)
  })

  it('refits the editor band each time editing turns on again', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing, focus } = mountMapCanvas({ fence: FENCE, bottomInset: 320 })
    await flush()

    editing.value = true
    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()
    const boundsAfterFirstEntry = fake.calls.bounds.length
    expect(boundsAfterFirstEntry).toBe(1)
    expect(fake.calls.bounds.at(-1)?.avoid).toEqual([40, 332, 40, 40])

    editing.value = false
    await flush()
    await nextTick()
    editing.value = true
    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()

    expect(fake.calls.bounds).toHaveLength(boundsAfterFirstEntry + 1)
    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 332, 40, 40]),
    )
  })
})

describe('MapCanvas fence editor', () => {
  it('draws the old fence circle under the new centre circle while a pick is pending', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({
      fence: FENCE,
      fenceFrom: { lng: 116.39, lat: 39.9, radius: 500 },
      editing: true,
    })
    await flush()

    expect(fake.calls.circleCalls).toHaveLength(2)
    const old = fake.calls.circleCalls[0]
    expect(old?.options.center).toEqual([116.39, 39.9])
    expect(old?.options.radius).toBe(500)
    expect(old?.options.strokeColor).toBe('#6b6b6c')
    const current = fake.calls.circleCalls[1]
    expect(current?.options.center).toEqual([116.4, 39.91])
    expect(current?.options.strokeColor).toBe('#00FF00')
    const oldPin = fake.calls.markers.find(
      (marker) =>
        marker.content != null &&
        !(marker.content instanceof HTMLElement) &&
        marker.content.includes('opacity:0.55') &&
        marker.position[0] === 116.39 &&
        marker.position[1] === 39.9,
    )
    expect(oldPin?.content instanceof HTMLElement).toBe(false)
  })

  it('shows the named chip with an edit icon and the tap prompt without one', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    const centrePin = () =>
      fake.calls.markers.filter((marker) => marker.title === 'Fence centre').at(-1)
    const root = () => markerElement(centrePin())
    const head = () => root().querySelector('span')
    const tail = () => root().querySelector<HTMLDivElement>('span + div')

    expect(centrePin()?.bubble).toBe(true)
    expect(root().style.transform).toBe('translate(-50%, -100%)')
    expect(root().querySelector('img')).toBeNull()
    expect(head()?.textContent).toBe('Home')
    expect(head()?.style.backgroundColor).toBe('rgb(255, 95, 95)')
    expect(head()?.style.color).toBe('rgb(255, 255, 255)')
    expect(head()?.style.borderTop).toBe('')
    expect(head()?.style.cursor).toBe('pointer')
    expect(head()?.querySelector('svg')).not.toBeNull()
    expect(tail()?.style.borderTopColor).toBe('rgb(255, 95, 95)')

    fence.value = { ...FENCE, name: '   ' }
    await flush()
    await nextTick()
    expect(root().querySelector('img')).toBeNull()
    expect(root().querySelector('svg')).toBeNull()
    expect(head()?.textContent).toBe('Tap to enter name')
    expect(head()?.style.cursor).toBe('pointer')

    fence.value = { ...FENCE, name: 'Front gate' }
    await flush()
    await nextTick()
    expect(head()?.textContent).toBe('Front gate')
    expect(root().querySelector('svg')).not.toBeNull()
  })

  it('keeps the viewer centre chip free of the pencil', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE })
    await flush()

    const centre = fake.calls.markers.find((marker) => marker.title === 'Fence centre')
    const head = markerElement(centre).querySelector('span')
    expect(head?.textContent).toBe('Home')
    expect(head?.querySelector('svg')).toBeNull()
    expect(head?.style.cursor).toBe('')
  })
})

describe('MapCanvas old fence', () => {
  const OLD = { lng: 116.39, lat: 39.9, radius: 500 }

  function oldCircleCall(fake: FakeAmapCalls) {
    return fake.circleCalls.find((call) => call.options.strokeColor === '#6b6b6c')
  }

  function oldPinCall(fake: FakeAmapCalls): MarkerCall | undefined {
    return fake.markers.find(
      (marker) =>
        marker.content != null &&
        !(marker.content instanceof HTMLElement) &&
        marker.content.includes('opacity:0.55') &&
        marker.position[0] === OLD.lng &&
        marker.position[1] === OLD.lat,
    )
  }

  it('emits old-fence-click from the old circle and the dimmed old pin without bubbling', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { oldFenceClicks } = mountMapCanvas({
      fence: FENCE,
      fenceFrom: OLD,
      editing: true,
    })
    await flush()

    const circle = oldCircleCall(fake.calls)
    expect(circle?.options.bubble).toBe(false)
    expect(circle?.clickHandlers).toHaveLength(1)
    circle?.clickHandlers[0]?.()
    expect(oldFenceClicks).toHaveLength(1)

    const pin = oldPinCall(fake.calls)
    expect(pin?.bubble).toBe(false)
    expect(pin?.clickHandlers).toHaveLength(1)
    pin?.clickHandlers[0]?.()
    expect(oldFenceClicks).toHaveLength(2)
  })

  it('fits the old fence circle when focused', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({
      fence: FENCE,
      fenceFrom: OLD,
      editing: true,
      bottomInset: 320,
    })
    await flush()

    focus.value = circleFocusAt(OLD.lng, OLD.lat, OLD.radius)
    await flush()
    await nextTick()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(OLD.lng, OLD.lat, OLD.radius, [40, 332, 40, 40]),
    )
  })

  it('fits the preview circle when focused', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { focus } = mountMapCanvas({
      fence: FENCE,
      fenceFrom: OLD,
      editing: true,
      bottomInset: 320,
    })
    await flush()

    focus.value = fenceCircleFocus()
    await flush()
    await nextTick()

    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, FENCE.radius, [40, 332, 40, 40]),
    )
  })

  it('ignores the old-fence tap that follows a long-press pick', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { oldFenceClicks, picks } = mountMapCanvas({
      fence: FENCE,
      fenceFrom: OLD,
      editing: true,
    })
    await flush()
    const container = mapContainer()

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      vi.advanceTimersByTime(550)
      expect(picks).toHaveLength(1)
      oldCircleCall(fake.calls)?.clickHandlers[0]?.()
      expect(oldFenceClicks).toHaveLength(0)

      clickMap(window, 'mouseup', 100, 100)
      clickMap(container, 'mousedown', 100, 100)
      clickMap(window, 'mouseup', 100, 100)
      oldCircleCall(fake.calls)?.clickHandlers[0]?.()
      expect(oldFenceClicks).toHaveLength(1)
    } finally {
      vi.useRealTimers()
    }
  })
})

function markerElement(marker: MarkerCall | undefined): HTMLElement {
  const content = marker?.content
  if (!(content instanceof HTMLElement)) throw new Error('marker content is not an element')
  return content
}

function mapContainer(): HTMLElement {
  const el = active?.host.querySelector('.relative.z-0 > div')
  if (!(el instanceof HTMLElement)) throw new Error('map container is missing')
  return el
}

function pickAt(fake: FakeAmapCalls, x: number, y: number) {
  const mapValue = fake.maps[0]
  if (!mapValue) throw new Error('map is missing')
  return mapValue.containerToLngLat({ getX: () => x, getY: () => y })
}

function clickMap(target: EventTarget, type: string, x: number, y: number): void {
  target.dispatchEvent(
    new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }),
  )
}

function touchMap(target: EventTarget, type: string, x: number, y: number): void {
  const event = new Event(type, { cancelable: true })
  const touch = { clientX: x, clientY: y }
  Object.defineProperty(event, 'touches', { value: [touch] })
  Object.defineProperty(event, 'changedTouches', { value: [touch] })
  target.dispatchEvent(event)
}

function touchMapMulti(
  target: EventTarget,
  type: string,
  points: Array<{ x: number; y: number }>,
  remaining: Array<{ x: number; y: number }> = points,
): void {
  const event = new Event(type, { cancelable: true })
  const toTouch = (point: { x: number; y: number }) => ({ clientX: point.x, clientY: point.y })
  Object.defineProperty(event, 'touches', { value: remaining.map(toTouch) })
  Object.defineProperty(event, 'changedTouches', { value: points.map(toTouch) })
  target.dispatchEvent(event)
}

describe('MapCanvas picker long press', () => {
  it('shows the hint while pressed and hides it on release without a pick', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE, bottomInset: 480 })
    await flush()
    const container = mapContainer()

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      await nextTick()

      const hint = active!.host.querySelector<HTMLElement>('[role="status"]')
      expect(hint?.textContent).toContain('Long press to set the fence')
      expect(hint?.getAttribute('style')).toContain('calc(50% - 240px)')

      vi.advanceTimersByTime(120)
      clickMap(window, 'mouseup', 100, 100)
      await nextTick()

      expect(picks).toEqual([])
      expect(active!.host.querySelector('[role="status"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the hint during a long press and hides it once the pick fires', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()
    const expected = pickAt(fake.calls, 100, 100)

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).not.toBeNull()

      vi.advanceTimersByTime(549)
      expect(picks).toEqual([])
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).not.toBeNull()

      vi.advanceTimersByTime(1)
      expect(picks).toEqual([expected])
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).toBeNull()

      clickMap(window, 'mouseup', 100, 100)
      await nextTick()
      expect(picks).toEqual([expected])
      expect(active!.host.textContent).not.toContain('Long press to set the fence')
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancels the press and hides the hint when the pointer moves past the slop', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).not.toBeNull()

      clickMap(window, 'mousemove', 125, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).toBeNull()

      vi.advanceTimersByTime(600)
      clickMap(window, 'mouseup', 125, 100)
      await nextTick()

      expect(picks).toEqual([])
      expect(active!.host.textContent).not.toContain('Long press to set the fence')
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the mouse press alive when the map fires dragstart during the press', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()
    const expected = pickAt(fake.calls, 100, 100)

    vi.useFakeTimers()
    try {
      clickMap(container, 'mousedown', 100, 100)
      fake.calls.mapHandlers.dragstart?.[0]?.()
      vi.advanceTimersByTime(550)
      expect(picks).toEqual([expected])
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps a touch long press through jitter within the slop and a map dragstart', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()
    const expected = pickAt(fake.calls, 100, 100)

    vi.useFakeTimers()
    try {
      touchMap(container, 'touchstart', 100, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).not.toBeNull()
      touchMap(container, 'touchmove', 103, 102)
      fake.calls.mapHandlers.dragstart?.[0]?.()
      vi.advanceTimersByTime(549)
      expect(picks).toEqual([])
      vi.advanceTimersByTime(1)
      expect(picks).toEqual([expected])
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).toBeNull()

      touchMap(container, 'touchend', 103, 102)
      await nextTick()
      expect(active!.host.textContent).not.toContain('Long press to set the fence')
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancels a touch long press and hides the hint when the finger moves past the slop', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()

    vi.useFakeTimers()
    try {
      touchMap(container, 'touchstart', 100, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).not.toBeNull()

      touchMap(container, 'touchmove', 115, 100)
      await nextTick()
      expect(active!.host.querySelector('[role="status"]')).toBeNull()

      vi.advanceTimersByTime(600)
      touchMap(container, 'touchend', 115, 100)
      await nextTick()

      expect(picks).toEqual([])
      expect(active!.host.textContent).not.toContain('Long press to set the fence')
    } finally {
      vi.useRealTimers()
    }
  })

  it('picks from a touch long press and ignores the synthesized mouse tap after it', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true, fence: FENCE })
    await flush()
    const container = mapContainer()
    const expected = pickAt(fake.calls, 100, 100)

    vi.useFakeTimers()
    try {
      touchMap(container, 'touchstart', 100, 100)
      vi.advanceTimersByTime(600)
      expect(picks).toEqual([expected])

      touchMap(container, 'touchend', 100, 100)
      vi.advanceTimersByTime(50)
      clickMap(container, 'mousedown', 100, 100)
      clickMap(window, 'mouseup', 100, 100)
      await nextTick()

      expect(picks).toEqual([expected])
      expect(active!.host.textContent).not.toContain('Long press to set the fence')
    } finally {
      vi.useRealTimers()
    }
  })

  it('blocks the webview context menu and selects nothing on the picker map surface', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ editing: true })
    await flush()
    const container = mapContainer()

    expect(active!.host.querySelector('.map-surface')).not.toBeNull()
    expect(container.classList.contains('map-picker-surface')).toBe(true)
    const event = new Event('contextmenu', { bubbles: true, cancelable: true })
    container.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('marks the viewer map surface without intercepting its context menu', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()
    const container = mapContainer()

    expect(active!.host.querySelector('.map-surface')).not.toBeNull()
    expect(container.classList.contains('map-picker-surface')).toBe(false)
    const event = new Event('contextmenu', { bubbles: true, cancelable: true })
    container.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

function tap(type: 'touchend' | 'mouseup'): AMapClickEvent {
  return { originEvent: new Event(type, { cancelable: true }) }
}

describe('MapCanvas ghost clicks', () => {
  const DEVICE = { lng: 116.4, lat: 39.91 }

  it('cancels the touchend ghost click on the device marker', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { deviceClicks } = mountMapCanvas({ marker: DEVICE })
    await flush()

    const event = tap('touchend')
    deviceMarkerCalls(fake.calls)[0]?.clickHandlers[0]?.(event)

    expect(event.originEvent?.defaultPrevented).toBe(true)
    expect(deviceClicks).toHaveLength(1)
  })

  it('cancels the touchend ghost click on the me dot', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { meClicks } = mountMapCanvas({ me: { lng: 121.47, lat: 31.23 } })
    await flush()

    const event = tap('touchend')
    meMarkerCalls(fake.calls)[0]?.clickHandlers[0]?.(event)

    expect(event.originEvent?.defaultPrevented).toBe(true)
    expect(meClicks).toHaveLength(1)
  })

  it('cancels the touchend ghost click on the fence circle', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fenceClicks } = mountMapCanvas({ fence: FENCE })
    await flush()

    const event = tap('touchend')
    fake.calls.circleCalls[0]?.clickHandlers[0]?.(event)

    expect(event.originEvent?.defaultPrevented).toBe(true)
    expect(fenceClicks).toHaveLength(1)
  })

  it('cancels the touchend ghost click on a shared point pin', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { selected } = mountMapCanvas({ points: SHARED })
    await flush()

    const event = tap('touchend')
    sharedPinCalls(fake.calls)[1]?.clickHandlers[0]?.(event)

    expect(event.originEvent?.defaultPrevented).toBe(true)
    expect(selected).toEqual([1])
  })

  it('cancels the touchend ghost click on a track dot', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { trackSelections } = mountMapCanvas({ track })
    await flush()

    const data: AMapMassData = { lnglat: [116.4, 39.91], style: 0, index: 1 }
    const event = { ...tap('touchend'), data }
    fake.calls.massMarks[0]?.clickHandlers[0]?.(event)

    expect(event.originEvent?.defaultPrevented).toBe(true)
    expect(trackSelections).toEqual([1])
  })

  it('leaves the picker map click unwired once picks come from a long press', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { picks } = mountMapCanvas({ editing: true })
    await flush()

    fake.calls.mapHandlers.click?.[0]?.(tap('touchend'))
    expect(picks).toEqual([])
  })

  it('leaves a real mouseup click on the device marker untouched', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { deviceClicks } = mountMapCanvas({ marker: DEVICE, editing: true })
    await flush()

    const markerEvent = tap('mouseup')
    deviceMarkerCalls(fake.calls)[0]?.clickHandlers[0]?.(markerEvent)

    expect(markerEvent.originEvent?.defaultPrevented).toBe(false)
    expect(deviceClicks).toHaveLength(1)
  })
})

describe('MapCanvas teardown', () => {
  it('loses the map canvas WebGL context so the native graphics memory is released', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ track })
    await flush()

    const container = active!.host.querySelector('.relative.z-0 > div')
    expect(container).not.toBeNull()
    container!.append(document.createElement('canvas'))

    const loseContext = vi.fn()
    const gl = { getExtension: vi.fn(() => ({ loseContext })) }
    // SAFETY: the stub answers the two context ids the component asks for; jsdom
    // has no WebGL, so the runner only needs the component's call path, not a context.
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(((type: string) => (type === 'webgl' ? gl : null)) as never)

    try {
      active?.app.unmount()
      await flush()

      expect(fake.calls.destroys).toBe(1)
      expect(gl.getExtension).toHaveBeenCalledWith('WEBGL_lose_context')
      expect(loseContext).toHaveBeenCalledTimes(1)
    } finally {
      getContext.mockRestore()
    }
  })
})

describe('MapCanvas map theme', () => {
  type MapOptions = {
    center?: [number, number]
    zoom?: number
    viewMode?: '2D' | '3D'
    resizeEnable?: boolean
    mapStyle?: string
  }

  afterEach(() => {
    document.documentElement.classList.remove('dark', 'custom')
  })

  function recordMapStyles(fake: ReturnType<typeof createFakeAmap>): (string | undefined)[] {
    const styles: (string | undefined)[] = []
    const OriginalMap = fake.amap.Map
    class RecordingMap extends OriginalMap {
      constructor(container: HTMLElement, options: MapOptions = {}) {
        super(container, options)
        styles.push(options.mapStyle)
      }
    }
    fake.amap.Map = RecordingMap
    return styles
  }

  it('starts light with the whitesmoke style', async () => {
    const fake = createFakeAmap()
    const styles = recordMapStyles(fake)
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()

    expect(styles).toEqual(['amap://styles/whitesmoke'])
  })

  it('starts dark when the document is dark', async () => {
    document.documentElement.classList.add('dark')
    const fake = createFakeAmap()
    const styles = recordMapStyles(fake)
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()

    expect(styles).toEqual(['amap://styles/dark'])
  })

  it('switches the map style when the document theme class toggles', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()
    const map = fake.calls.maps.at(-1)
    if (!map) throw new Error('map is missing')
    const setMapStyle = vi.fn()
    Object.assign(map, { setMapStyle })

    document.documentElement.classList.add('dark')
    await flush()
    expect(setMapStyle).toHaveBeenCalledTimes(1)
    expect(setMapStyle).toHaveBeenLastCalledWith('amap://styles/dark')

    document.documentElement.classList.add('custom')
    await flush()
    expect(setMapStyle).toHaveBeenCalledTimes(1)

    document.documentElement.classList.remove('dark')
    await flush()
    expect(setMapStyle).toHaveBeenCalledTimes(2)
    expect(setMapStyle).toHaveBeenLastCalledWith('amap://styles/whitesmoke')
  })

  it('tolerates a map without setMapStyle when the theme toggles', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({})
    await flush()

    document.documentElement.classList.add('dark')
    await flush()

    expect(fake.calls.maps).toHaveLength(1)
    expect(fake.calls.destroys).toBe(0)
  })
})

function sharedPinCalls(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) =>
    SHARED_POSITIONS.has(`${marker.position[0]},${marker.position[1]}`),
  )
}

function meMarkerCalls(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
}

function deviceMarkerCalls(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'Device location')
}

function eastEdgePoint(center: { lng: number; lat: number }, radius: number): AMapPoint {
  const bearing = (135 * Math.PI) / 180
  const METERS_PER_DEGREE_LAT = 111320
  const dLat = (radius * Math.cos(bearing)) / METERS_PER_DEGREE_LAT
  const dLng =
    (radius * Math.sin(bearing)) /
    (METERS_PER_DEGREE_LAT * Math.max(Math.cos((center.lat * Math.PI) / 180), 1e-6))
  return { lng: center.lng + dLng, lat: center.lat + dLat }
}

function radiusHandleCall(calls: FakeAmapCalls): MarkerCall | undefined {
  return calls.markers.filter((marker) => marker.title === 'Fence radius').at(-1)
}

function radiusLabelCallCount(calls: FakeAmapCalls, text: string): number {
  return calls.markers.filter(
    (marker) => marker.content instanceof HTMLElement && marker.content.textContent === text,
  ).length
}

function radiusLabelCall(calls: FakeAmapCalls, text: string): MarkerCall | undefined {
  return calls.markers.find(
    (marker) => marker.content instanceof HTMLElement && marker.content.textContent === text,
  )
}

function radiusLineCall(calls: FakeAmapCalls): PolylineCall | undefined {
  return calls.polylineCalls.at(-1)
}

function dragPointTo(fake: FakeAmapCalls, point: AMapPoint) {
  const mapValue = fake.maps[0]
  if (!mapValue) throw new Error('map is missing')
  const pixel = mapValue.lngLatToContainer([point.lng, point.lat])
  return { x: pixel.getX(), y: pixel.getY() }
}

describe('MapCanvas fence radius overlays', () => {
  it('draws the radius line, the handle and the length label only while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing } = mountMapCanvas({ fence: FENCE })
    await flush()

    expect(fake.calls.polylines).toBe(0)
    expect(radiusHandleCall(fake.calls)).toBeUndefined()
    expect(radiusLabelCall(fake.calls, '300 m')).toBeUndefined()

    editing.value = true
    await flush()
    await nextTick()

    expect(fake.calls.polylines).toBe(1)
    const handle = radiusHandleCall(fake.calls)
    expect(handle?.bubble).toBe(true)
    expect(handle?.position).toEqual([
      eastEdgePoint(FENCE, FENCE.radius).lng,
      eastEdgePoint(FENCE, FENCE.radius).lat,
    ])
    const label = radiusLabelCall(fake.calls, '300 m')
    expect(label?.position).toEqual([
      eastEdgePoint(FENCE, FENCE.radius / 2).lng,
      eastEdgePoint(FENCE, FENCE.radius / 2).lat,
    ])
    expect(markerElement(label).textContent).toBe('300 m')
  })

  it('creates no centre tick markers in the radius scale while editing', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing } = mountMapCanvas({ fence: FENCE })
    await flush()

    const tickMarkers = () =>
      fake.calls.markers.filter(
        (marker) => marker.content instanceof HTMLElement && marker.content.style.width === '2px',
      )
    expect(tickMarkers()).toHaveLength(0)

    editing.value = true
    await flush()
    await nextTick()

    expect(tickMarkers()).toHaveLength(0)
    expect(radiusHandleCall(fake.calls)).toBeDefined()
    expect(radiusLabelCall(fake.calls, '300 m')).toBeDefined()
  })

  it('styles the radius label with the muted surface and secondary text tokens', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    const label = radiusLabelCall(fake.calls, '300 m')
    expect(label).toBeDefined()
    const pill = markerElement(label)
    expect(pill.style.cssText).toContain('var(--color-surface-muted)')
    expect(pill.style.cssText).toContain('var(--color-text-secondary)')
  })

  it('moves the handle and relabels in place when the preview radius changes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    const handle = radiusHandleCall(fake.calls)
    const line = radiusLineCall(fake.calls)
    const markersBefore = fake.calls.markers.length
    const polylinesBefore = fake.calls.polylines

    fence.value = { ...FENCE, radius: 500 }
    await flush()
    await nextTick()

    expect(fake.calls.markers).toHaveLength(markersBefore)
    expect(fake.calls.polylines).toBe(polylinesBefore)
    expect(handle?.setPosition.at(-1)).toEqual([
      eastEdgePoint(FENCE, 500).lng,
      eastEdgePoint(FENCE, 500).lat,
    ])
    expect(line?.setPath.at(-1)).toEqual([
      [FENCE.lng, FENCE.lat],
      [eastEdgePoint(FENCE, 500).lng, eastEdgePoint(FENCE, 500).lat],
    ])
    expect(radiusLabelCall(fake.calls, '500 m')).toBeDefined()
    expect(fake.calls.circleCalls.at(-1)?.setRadius).toEqual([500])
  })

  it('removes the radius overlays when editing turns off', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()
    const handle = radiusHandleCall(fake.calls)
    const label = radiusLabelCall(fake.calls, '300 m')
    const polylinesWhileEditing = fake.calls.polylines
    expect(handle).toBeDefined()
    expect(label).toBeDefined()

    editing.value = false
    await flush()
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(handle?.markerRef)
    expect(fake.calls.removes.flat()).toContain(label?.markerRef)
    expect(fake.calls.polylines).toBe(polylinesWhileEditing)
    expect(radiusLabelCallCount(fake.calls, '300 m')).toBe(1)
    expect(fake.calls.markers.filter((marker) => marker.title === 'Fence radius')).toHaveLength(1)
  })
})

describe('MapCanvas fence radius in-place updates', () => {
  it('keeps the handle, line and label alive across consecutive radius changes', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()

    const handle = radiusHandleCall(fake.calls)
    const label = radiusLabelCall(fake.calls, '300 m')
    const line = radiusLineCall(fake.calls)
    const markersBefore = fake.calls.markers.length
    const polylinesBefore = fake.calls.polylines

    fence.value = { ...FENCE, radius: 500 }
    await flush()
    await nextTick()
    fence.value = { ...FENCE, radius: 800 }
    await flush()
    await nextTick()

    expect(fake.calls.markers).toHaveLength(markersBefore)
    expect(fake.calls.polylines).toBe(polylinesBefore)
    expect(radiusHandleCall(fake.calls)?.markerRef).toBe(handle?.markerRef)
    expect(radiusLabelCall(fake.calls, '800 m')?.markerRef).toBe(label?.markerRef)
    expect(handle?.setPosition).toEqual([
      [eastEdgePoint(FENCE, 500).lng, eastEdgePoint(FENCE, 500).lat],
      [eastEdgePoint(FENCE, 800).lng, eastEdgePoint(FENCE, 800).lat],
    ])
    expect(line?.setPath).toEqual([
      [
        [FENCE.lng, FENCE.lat],
        [eastEdgePoint(FENCE, 500).lng, eastEdgePoint(FENCE, 500).lat],
      ],
      [
        [FENCE.lng, FENCE.lat],
        [eastEdgePoint(FENCE, 800).lng, eastEdgePoint(FENCE, 800).lat],
      ],
    ])
    expect(fake.calls.circleCalls.at(-1)?.setRadius).toEqual([500, 800])
  })

  it('relabels the radius label through setContent on a radius change', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()
    const label = radiusLabelCall(fake.calls, '300 m')
    expect(label).toBeDefined()

    fence.value = { ...FENCE, radius: 600 }
    await flush()
    await nextTick()

    const next = label?.contents.at(-1)
    expect(next instanceof HTMLElement).toBe(true)
    if (next instanceof HTMLElement) expect(next.textContent).toBe('600 m')
    expect(radiusLabelCall(fake.calls, '600 m')?.markerRef).toBe(label?.markerRef)
    expect(fake.calls.markers.filter((marker) => marker.title === 'Fence radius')).toHaveLength(1)
  })

  it('rebuilds the radius overlays when the centre moves', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()
    const handle = radiusHandleCall(fake.calls)
    const markersBefore = fake.calls.markers.length
    const polylinesBefore = fake.calls.polylines
    expect(handle).toBeDefined()

    fence.value = { ...FENCE, lng: 116.42, radius: 500 }
    await flush()
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(handle?.markerRef)
    expect(radiusHandleCall(fake.calls)?.markerRef).not.toBe(handle?.markerRef)
    expect(fake.calls.markers).toHaveLength(markersBefore + 3)
    expect(fake.calls.polylines).toBe(polylinesBefore + 1)
    expect(radiusHandleCall(fake.calls)?.setPosition).toEqual([])
    expect(radiusHandleCall(fake.calls)?.position).toEqual([
      eastEdgePoint({ ...FENCE, lng: 116.42 }, 500).lng,
      eastEdgePoint({ ...FENCE, lng: 116.42 }, 500).lat,
    ])
  })
})

function zoomTo(fake: ReturnType<typeof createFakeAmap>, zoom: number): void {
  const mapValue = fake.calls.maps[0]
  if (!mapValue) throw new Error('map is missing')
  mapValue.setZoomAndCenter(zoom, [FENCE.lng, FENCE.lat])
  fake.calls.mapHandlers.zoomend?.[0]?.()
}

describe('MapCanvas fence radius zoom threshold', () => {
  it('fades the radius overlays with the circle size across the zoom threshold', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { editing } = mountMapCanvas({ fence: FENCE })
    await flush()
    editing.value = true
    await flush()
    await nextTick()

    zoomTo(fake, 18)
    const handleRoot = markerElement(radiusHandleCall(fake.calls))
    const labelRoot = markerElement(radiusLabelCall(fake.calls, '300 m'))
    const line = radiusLineCall(fake.calls)
    expect(handleRoot.style.opacity).toBe('1')
    expect(handleRoot.style.pointerEvents).toBe('')
    expect(labelRoot.style.opacity).toBe('1')
    expect(line?.setOptions.at(-1)).toEqual({ strokeOpacity: 1 })

    zoomTo(fake, 17)
    expect(handleRoot.style.opacity).toBe('0')
    expect(handleRoot.style.pointerEvents).toBe('none')
    expect(labelRoot.style.opacity).toBe('0')
    expect(line?.setOptions.at(-1)).toEqual({ strokeOpacity: 0 })

    zoomTo(fake, 18)
    expect(handleRoot.style.opacity).toBe('1')
    expect(handleRoot.style.pointerEvents).toBe('')
    expect(labelRoot.style.opacity).toBe('1')
    expect(line?.setOptions.at(-1)).toEqual({ strokeOpacity: 1 })
  })

  it('draws fresh radius overlays hidden while the circle stays below the threshold', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence } = mountMapCanvas({ fence: FENCE, editing: true })
    await flush()
    await nextTick()

    expect(markerElement(radiusHandleCall(fake.calls)).style.opacity).toBe('0')
    expect(markerElement(radiusLabelCall(fake.calls, '300 m')).style.opacity).toBe('0')
    expect(radiusLineCall(fake.calls)?.setOptions.at(-1)).toEqual({ strokeOpacity: 0 })

    fence.value = { ...FENCE, radius: 500 }
    await flush()
    await nextTick()

    expect(markerElement(radiusLabelCall(fake.calls, '500 m')).style.opacity).toBe('0')
    expect(radiusLineCall(fake.calls)?.setOptions.at(-1)).toEqual({ strokeOpacity: 0 })
  })
})

function mountEditingMap(
  initial: { editing?: boolean; focus?: MapFocus | null; fence?: DeviceFence } = {},
) {
  const fake = createFakeAmap()
  loadAMapMock.mockResolvedValue(fake.amap)
  editorApiMocks.getDeviceFence.mockResolvedValue(initial.fence ?? FENCE)
  editorApiMocks.getDeviceRealtimeLocation.mockResolvedValue(null)
  const i18n = createTestI18n()
  const deviceId = shallowRef<number | null>(7)
  const focus = shallowRef<MapFocus | null>(initial.focus ?? null)
  let editor: FenceEditor | null = null
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      const instance = useFenceEditor(deviceId, i18n.global.t)
      editor = instance
      instance.editing.value = initial.editing ?? true
      watch(
        () => instance.preview.value,
        (preview) => {
          if (instance.editing.value && preview) focus.value = circleFocus(preview)
        },
      )
      return () =>
        h(MapCanvas, {
          center: instance.mapCenter.value,
          fence: instance.editing.value ? instance.preview.value : instance.fence.value,
          editing: instance.editing.value,
          focus: focus.value,
          onPick: (point: AMapPoint) => instance.pickCenter(point),
        })
    },
  })
  app.use(createPinia())
  app.use(PiniaColada)
  app.use(i18n)
  app.mount(host)
  active = { app, host }
  return {
    fake,
    focus,
    // SAFETY: setup ran synchronously during mount, so the editor is assigned.
    get editor(): FenceEditor {
      if (!editor) throw new Error('fence editor is missing')
      return editor
    },
  }
}

describe('MapCanvas fence radius drag', () => {
  function attachHandle(calls: FakeAmapCalls): HTMLElement {
    const handle = radiusHandleCall(calls)
    if (!handle) throw new Error('radius handle is missing')
    const dot = markerElement(handle)
    mapContainer().appendChild(dot)
    return dot
  }

  it('clamps a far drag to the max radius and follows with the circle, handle and label', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    const handle = radiusHandleCall(fake.calls)
    dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
    const far = { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 }
    const point = dragPointTo(fake.calls, far)
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: point.x, clientY: point.y }))
    await flush()
    await nextTick()

    expect(editor.radius.value).toBe(MAX_RADIUS)
    expect(fake.calls.circleCalls.at(-1)?.setRadius).toEqual([MAX_RADIUS])
    const dragged = radiusHandleCall(fake.calls)
    expect(dragged?.markerRef).toBe(handle?.markerRef)
    expect(dragged?.setPosition.at(-1)).toEqual([
      eastEdgePoint(FENCE, MAX_RADIUS).lng,
      eastEdgePoint(FENCE, MAX_RADIUS).lat,
    ])
    expect(radiusLabelCall(fake.calls, `${MAX_RADIUS} m`)).toBeDefined()

    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await flush()
    const near = dragPointTo(fake.calls, { lng: FENCE.lng + 0.0005, lat: FENCE.lat })
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: near.x, clientY: near.y }))
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)
  })

  it('clamps a close drag to the minimum radius', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
    const near = dragPointTo(fake.calls, { lng: FENCE.lng + 0.0005, lat: FENCE.lat })
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: near.x, clientY: near.y }))
    await flush()
    expect(editor.radius.value).toBe(MIN_RADIUS)
    window.dispatchEvent(new MouseEvent('mouseup', {}))
  })

  it('passes an in-range drag distance to the editor radius setter', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
    const target = { lng: FENCE.lng + 0.006, lat: FENCE.lat }
    const point = dragPointTo(fake.calls, target)
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: point.x, clientY: point.y }))
    await flush()
    expect(editor.radius.value).toBe(Math.round(distanceMeters(FENCE, target)))
    expect(editor.radius.value).toBeGreaterThan(MIN_RADIUS)
    expect(editor.radius.value).toBeLessThan(MAX_RADIUS)
    window.dispatchEvent(new MouseEvent('mouseup', {}))
  })

  it('does not turn a handle press into a fence pick', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    vi.useFakeTimers()
    try {
      dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
      vi.advanceTimersByTime(600)
      window.dispatchEvent(new MouseEvent('mouseup', {}))
      expect(editor.pending.value).toBeNull()
      expect(editor.preview.value).toEqual({
        id: FENCE.id,
        name: FENCE.name,
        lng: FENCE.lng,
        lat: FENCE.lat,
        radius: FENCE.radius,
      })
      expect(active!.host.querySelector('[role="status"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the camera alone during the drag and refits once on release', async () => {
    const { fake, editor, focus } = mountEditingMap({ focus: fenceCircleFocus() })
    await flush()
    await nextTick()
    const boundsBefore = fake.calls.bounds.length
    expect(boundsBefore).toBeGreaterThanOrEqual(1)
    const dot = attachHandle(fake.calls)
    dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
    const far = dragPointTo(fake.calls, { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 })
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: far.x, clientY: far.y }))
    await flush()
    await nextTick()
    expect(editor.radius.value).toBe(MAX_RADIUS)
    expect(focus.value?.kind).toBe('circle')
    if (focus.value?.kind !== 'circle') throw new Error('focus is not a circle')
    expect(fake.calls.bounds.length).toBe(boundsBefore)

    window.dispatchEvent(new MouseEvent('mouseup', {}))
    await flush()
    expect(fake.calls.bounds.length).toBe(boundsBefore + 1)
    expect(fake.calls.bounds.at(-1)).toEqual(
      circleBoundsCall(FENCE.lng, FENCE.lat, MAX_RADIUS, [40, 40, 40, 40]),
    )
  })

  it('drags the handle with touch gestures', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    touchMap(dot, 'touchstart', 0, 0)
    const far = dragPointTo(fake.calls, { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 })
    touchMap(window, 'touchmove', far.x, far.y)
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)
    touchMap(window, 'touchend', far.x, far.y)
    await flush()
    const near = dragPointTo(fake.calls, { lng: FENCE.lng + 0.0005, lat: FENCE.lat })
    touchMap(window, 'touchmove', near.x, near.y)
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)
  })

  it('does not mutate the radius when a pinch starts on the handle', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    touchMapMulti(dot, 'touchstart', [
      { x: 0, y: 0 },
      { x: 60, y: 20 },
    ])
    touchMapMulti(window, 'touchmove', [
      { x: 10, y: 0 },
      { x: 70, y: 20 },
    ])
    await flush()
    await nextTick()

    expect(editor.radius.value).toBe(FENCE.radius)
    expect(fake.calls.circleCalls.at(-1)?.options.radius).toBe(FENCE.radius)
    expect(radiusHandleCall(fake.calls)?.position).toEqual([
      eastEdgePoint(FENCE, FENCE.radius).lng,
      eastEdgePoint(FENCE, FENCE.radius).lat,
    ])
    expect(radiusLabelCall(fake.calls, '300 m')).toBeDefined()
  })

  it('cancels the drag without a camera refit when a drag gains a second finger', async () => {
    const { fake, editor } = mountEditingMap({ focus: fenceCircleFocus() })
    await flush()
    await nextTick()
    const boundsBefore = fake.calls.bounds.length
    const dot = attachHandle(fake.calls)
    touchMap(dot, 'touchstart', 0, 0)
    const far = dragPointTo(fake.calls, { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 })
    touchMap(window, 'touchmove', far.x, far.y)
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)

    touchMapMulti(window, 'touchstart', [
      { x: far.x, y: far.y },
      { x: far.x - 80, y: far.y + 30 },
    ])
    const near = dragPointTo(fake.calls, { lng: FENCE.lng + 0.0005, lat: FENCE.lat })
    touchMap(window, 'touchmove', near.x, near.y)
    await flush()
    await nextTick()

    expect(editor.radius.value).toBe(MAX_RADIUS)
    expect(fake.calls.circleCalls.at(-1)?.setRadius).toEqual([MAX_RADIUS])
    expect(fake.calls.bounds.length).toBe(boundsBefore)
  })

  it('cancels an in-flight drag when the zoom threshold hides the overlays', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    zoomTo(fake, 18)
    expect(markerElement(radiusHandleCall(fake.calls)).style.opacity).toBe('1')
    const dot = attachHandle(fake.calls)
    dot.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }))
    const far = dragPointTo(fake.calls, { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 })
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: far.x, clientY: far.y }))
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)

    zoomTo(fake, 16)
    expect(markerElement(radiusHandleCall(fake.calls)).style.pointerEvents).toBe('none')

    const near = dragPointTo(fake.calls, { lng: FENCE.lng + 0.0005, lat: FENCE.lat })
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: near.x, clientY: near.y }))
    await flush()
    expect(editor.radius.value).toBe(MAX_RADIUS)
    window.dispatchEvent(new MouseEvent('mouseup', {}))
  })

  it('drags the handle again after a pinch', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const dot = attachHandle(fake.calls)
    touchMapMulti(dot, 'touchstart', [
      { x: 0, y: 0 },
      { x: 60, y: 20 },
    ])
    touchMapMulti(
      window,
      'touchend',
      [
        { x: 0, y: 0 },
        { x: 60, y: 20 },
      ],
      [],
    )
    const far = dragPointTo(fake.calls, { lng: FENCE.lng + 0.3, lat: FENCE.lat + 0.2 })
    touchMap(dot, 'touchstart', 0, 0)
    touchMap(window, 'touchmove', far.x, far.y)
    await flush()
    await nextTick()

    expect(editor.radius.value).toBe(MAX_RADIUS)
    expect(fake.calls.circleCalls.at(-1)?.setRadius).toEqual([MAX_RADIUS])
    touchMap(window, 'touchend', far.x, far.y)
  })
})

describe('MapCanvas fence name editing', () => {
  const UNNAMED: DeviceFence = { ...FENCE, name: '   ' }

  function centreCall(calls: FakeAmapCalls): MarkerCall {
    const marker = calls.markers.filter((item) => item.title === 'Fence centre').at(-1)
    if (!marker) throw new Error('fence centre marker is missing')
    return marker
  }

  function chipHead(root: HTMLElement): HTMLElement {
    const head = root.querySelector('span')
    if (!(head instanceof HTMLElement)) throw new Error('name chip head is missing')
    return head
  }

  function clearButtonOf(input: HTMLInputElement): HTMLElement {
    const span = input.nextElementSibling
    if (!(span instanceof HTMLElement)) throw new Error('name clear button is missing')
    return span
  }

  function pressClear(input: HTMLInputElement): MouseEvent {
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
    clearButtonOf(input).dispatchEvent(down)
    return down
  }

  function openNameInput(calls: FakeAmapCalls): HTMLInputElement {
    const centre = centreCall(calls)
    const root = markerElement(centre)
    mapContainer().appendChild(root)
    chipHead(root).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    const content = centre.contents.at(-1)
    if (!(content instanceof HTMLElement)) throw new Error('name input content is missing')
    mapContainer().appendChild(content)
    const input = content.querySelector('input')
    if (!(input instanceof HTMLInputElement)) throw new Error('name input is missing')
    return input
  }

  function committedContent(centre: MarkerCall): HTMLElement {
    const content = centre.contents.at(-1)
    if (!(content instanceof HTMLElement)) throw new Error('committed content is missing')
    return content
  }

  it('opens a focused input prefilled with the current name when the chip is tapped', async () => {
    const { fake } = mountEditingMap()
    await flush()
    await nextTick()
    const focusSpy = vi.spyOn(HTMLInputElement.prototype, 'focus')

    const input = openNameInput(fake.calls)

    expect(input.value).toBe('Home')
    expect(input.maxLength).toBe(MAX_NAME_LENGTH)
    expect(focusSpy).toHaveBeenCalledTimes(1)
    expect(focusSpy.mock.instances[0]).toBe(input)
    focusSpy.mockRestore()
  })

  it('commits the typed name on Enter and re-renders the chip', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    const centre = centreCall(fake.calls)

    input.value = 'Front gate'
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    expect(editor.data.value.name).toBe('Front gate')
    const chip = committedContent(centre)
    expect(chip.querySelector('input')).toBeNull()
    expect(chip.textContent).toBe('Front gate')

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Front gate')
  })

  it('commits the typed name on blur', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    const centre = centreCall(fake.calls)

    input.value = 'Back gate'
    input.dispatchEvent(new Event('blur'))
    expect(editor.data.value.name).toBe('Back gate')
    expect(committedContent(centre).textContent).toBe('Back gate')

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Back gate')
  })

  it('discards the typed name on Escape', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    const centre = centreCall(fake.calls)

    input.value = 'Wrong'
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    expect(editor.data.value.name).toBe('Home')
    const chip = committedContent(centre)
    expect(chip.querySelector('input')).toBeNull()
    expect(chip.textContent).toBe('Home')

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Home')
  })

  it('opens an empty input for an unnamed fence and keeps the tap prompt until committed', async () => {
    const { fake, editor } = mountEditingMap({ fence: UNNAMED })
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    const centre = centreCall(fake.calls)

    expect(input.value.trim()).toBe('')
    input.value = 'Home'
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    expect(editor.data.value.name).toBe('Home')
    expect(committedContent(centre).textContent).toBe('Home')

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Home')
  })

  it('reverts to the plain unnamed pin when editing exits without a name', async () => {
    const { fake, editor } = mountEditingMap({ fence: UNNAMED })
    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).querySelector('svg')).toBeNull()

    editor.editing.value = false
    await flush()
    await nextTick()

    const root = markerElement(centreCall(fake.calls))
    expect(root.tagName).toBe('IMG')
    expect(root.querySelector('span')).toBeNull()
    expect(root.querySelector('svg')).toBeNull()
  })

  it('clears the draft with the clear button while keeping the input open and focused', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    const centre = centreCall(fake.calls)
    const clear = clearButtonOf(input)

    const down = pressClear(input)

    expect(down.defaultPrevented).toBe(true)
    expect(clear.querySelector('svg')).not.toBeNull()
    expect(input.value).toBe('')
    expect(editor.data.value.name).toBe('Home')
    expect(document.activeElement).toBe(input)
    expect(committedContent(centre).querySelector('input')).not.toBeNull()
  })

  it('commits the cleared name on Enter and reverts to the unnamed prompt and pin', async () => {
    const { fake, editor } = mountEditingMap({ fence: UNNAMED })
    await flush()
    await nextTick()
    const input = openNameInput(fake.calls)
    input.value = 'Home'

    pressClear(input)
    expect(input.value).toBe('')

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )
    expect(editor.data.value.name).toBe('')

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Tap to enter name')

    editor.editing.value = false
    await flush()
    await nextTick()
    const root = markerElement(centreCall(fake.calls))
    expect(root.tagName).toBe('IMG')
    expect(root.querySelector('span')).toBeNull()
    expect(root.querySelector('svg')).toBeNull()
  })

  it('commits the cleared name without surfacing the drawer error', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const validateField = vi.spyOn(editor, 'validateField')
    const input = openNameInput(fake.calls)

    pressClear(input)
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    )

    expect(editor.data.value.name).toBe('')
    expect(editor.errors.value.name).toBeUndefined()
    expect(validateField).not.toHaveBeenCalled()

    await flush()
    await nextTick()
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Tap to enter name')
  })

  it('keeps the tap prompt after repeated empty name commits', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()

    const first = openNameInput(fake.calls)
    pressClear(first)
    first.dispatchEvent(new FocusEvent('blur', { bubbles: true, cancelable: false }))
    await flush()
    await nextTick()

    expect(editor.data.value.name).toBe('')
    expect(markerElement(centreCall(fake.calls)).textContent).toBe('Tap to enter name')

    for (let cycle = 0; cycle < 2; cycle += 1) {
      const input = openNameInput(fake.calls)
      expect(input.value).toBe('')

      input.dispatchEvent(new FocusEvent('blur', { bubbles: true, cancelable: false }))
      await flush()
      await nextTick()

      expect(editor.data.value.name).toBe('')
      expect(markerElement(centreCall(fake.calls)).textContent).toBe('Tap to enter name')
    }
  })

  it('styles the editing chip, prompt and input with the chunky tap-target metrics', async () => {
    const { fake } = mountEditingMap({ fence: UNNAMED })
    await flush()
    await nextTick()

    const promptHead = chipHead(markerElement(centreCall(fake.calls)))
    expect(promptHead.style.fontSize).toBe('13px')
    expect(promptHead.style.lineHeight).toBe('20px')
    expect(promptHead.style.padding).toBe('6px 12px')
    expect(promptHead.style.borderRadius).toBe('12px')
    expect(promptHead.style.minHeight).toBe('32px')
    expect(promptHead.style.maxWidth).toBe('200px')

    const input = openNameInput(fake.calls)
    expect(input.style.width).toBe('132px')
    expect(input.style.height).toBe('20px')
    expect(input.style.lineHeight).toBe('20px')
    const icon = clearButtonOf(input).querySelector('svg')
    expect(icon?.getAttribute('width')).toBe('12')
    expect(icon?.getAttribute('height')).toBe('12')
  })

  it('does not pick a fence centre or show the hint when pressing the name chip', async () => {
    const { fake, editor } = mountEditingMap()
    await flush()
    await nextTick()
    const root = markerElement(centreCall(fake.calls))
    mapContainer().appendChild(root)
    const head = chipHead(root)

    vi.useFakeTimers()
    try {
      head.dispatchEvent(
        new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true }),
      )
      vi.advanceTimersByTime(600)
      expect(editor.pending.value).toBeNull()
      expect(active!.host.querySelector('[role="status"]')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('MapCanvas pending fence schemes', () => {
  const OLD = { lng: 116.39, lat: 39.9, radius: 500 }
  const NEW = { id: 7, name: 'Home', lng: 116.5, lat: 39.9, radius: 300 }
  const SCHEME_LABELS = ['灰白导航', '流动箭头', '高亮主色', '极简细线', '深底浮层']

  function setStoredScheme(id: string | null): void {
    if (id == null) window.localStorage.removeItem('fence-map-scheme')
    else window.localStorage.setItem('fence-map-scheme', id)
  }

  function setStoredLegacyStyle(style: string | null): void {
    if (style == null) window.localStorage.removeItem('fence-conn-style')
    else window.localStorage.setItem('fence-conn-style', style)
  }

  function flowMarkerCalls(calls: FakeAmapCalls, stroke: string): MarkerCall[] {
    return calls.markers.filter(
      (marker) =>
        marker.content instanceof HTMLElement &&
        marker.content.querySelector('svg path')?.getAttribute('stroke') === stroke,
    )
  }

  function connectorLineCalls(
    calls: FakeAmapCalls,
    target: { lng: number; lat: number },
  ): PolylineCall[] {
    return calls.polylineCalls.filter(
      (call) =>
        call.options.path?.[1]?.[0] === target.lng && call.options.path?.[1]?.[1] === target.lat,
    )
  }

  function radiusLineFor(
    calls: FakeAmapCalls,
    target: { lng: number; lat: number; radius: number },
  ): PolylineCall | undefined {
    const edge = eastEdgePoint(target, target.radius)
    return [...calls.polylineCalls]
      .reverse()
      .find(
        (call) =>
          call.options.path?.[1]?.[0] === edge.lng && call.options.path?.[1]?.[1] === edge.lat,
      )
  }

  function switcherButtons(): HTMLButtonElement[] {
    return [...active!.host.querySelectorAll<HTMLButtonElement>('.fence-conn-switcher button')]
  }

  function clickSchemeOption(label: string): void {
    const button = switcherButtons().find((item) => item.textContent?.trim() === label)
    if (!button) throw new Error(`scheme option ${label} is missing`)
    button.click()
  }

  function centreMarkerCalls(calls: FakeAmapCalls): MarkerCall[] {
    return calls.markers.filter((marker) => marker.title === 'Fence centre')
  }

  function expectPoint(actual: [number, number] | undefined, lng: number, lat: number): void {
    expect(actual?.[0]).toBeCloseTo(lng, 10)
    expect(actual?.[1]).toBeCloseTo(lat, 10)
  }

  describe('灰白导航', () => {
    it('is the default scheme with the textured connector, muted pill and dashed scale', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const lines = connectorLineCalls(fake.calls, NEW)
      expect(lines).toHaveLength(2)
      expect(lines[0]?.options.strokeColor).toBe('#6b6b6c')
      expect(lines[0]?.options.strokeWeight).toBe(6)
      expect(lines[0]?.options.strokeOpacity).toBe(0.85)
      expect(lines[0]?.options.showDir).toBeUndefined()
      expect(lines[1]?.options.strokeColor).toBe('#ffffff')
      expect(lines[1]?.options.strokeWeight).toBe(4)
      expect(lines[1]?.options.showDir).toBe(true)
      expect(flowMarkerCalls(fake.calls, '#ffffff')).toHaveLength(0)
      expect(flowMarkerCalls(fake.calls, '#6b6b6c')).toHaveLength(0)
      expect(flowFrames.size).toBe(0)

      const scale = radiusLineFor(fake.calls, NEW)
      expect(scale?.options.strokeColor).toBe('#6b6b6c')
      expect(scale?.options.strokeWeight).toBe(2)
      expect(scale?.options.strokeStyle).toBe('dashed')
      expect(scale?.options.strokeDasharray).toEqual([6, 6])

      const label = radiusLabelCall(fake.calls, '300 m')
      expect(markerElement(label).style.cssText).toContain('var(--color-surface-muted)')
      expect(markerElement(label).style.cssText).toContain('var(--color-text-secondary)')
    })
  })

  describe('流动箭头', () => {
    beforeEach(() => {
      setStoredScheme('flow')
    })

    it('lays gray chevron markers along the old-to-new segment pointing at the bearing', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      expect(connectorLineCalls(fake.calls, NEW)).toHaveLength(0)
      const chevrons = flowMarkerCalls(fake.calls, '#6b6b6c')
      expect(chevrons).toHaveLength(7)
      for (const [index, chevron] of chevrons.entries()) {
        expect(chevron.bubble).toBe(false)
        expect(chevron.zIndex).toBe(131)
        expect(markerElement(chevron).style.transform).toBe('rotate(0deg)')
        expect(markerElement(chevron).style.width).toBe('9px')
        expectPoint(chevron.position, OLD.lng + (NEW.lng - OLD.lng) * (index / 7), OLD.lat)
      }

      const scale = radiusLineFor(fake.calls, NEW)
      expect(scale?.options.strokeColor).toBe('#6b6b6c')
      expect(scale?.options.strokeWeight).toBe(2)
      expect(scale?.options.strokeStyle).toBe('dashed')
      const label = radiusLabelCall(fake.calls, '300 m')
      expect(markerElement(label).style.cssText).toContain('var(--color-surface-muted)')
    })

    it('advances the chevrons toward the new centre across rAF frames', async () => {
      const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(0)
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      await nextTick()
      nowSpy.mockRestore()

      const chevrons = flowMarkerCalls(fake.calls, '#6b6b6c')
      flowFrames.get(1)?.(150)
      flowFrames.get(2)?.(225)

      expectPoint(chevrons[0]?.setPosition[0], OLD.lng + (NEW.lng - OLD.lng) * (0.5 / 7), OLD.lat)
      expectPoint(chevrons[3]?.setPosition[0], OLD.lng + (NEW.lng - OLD.lng) * 0.5, OLD.lat)
      expectPoint(chevrons[3]?.setPosition[1], OLD.lng + (NEW.lng - OLD.lng) * (3.75 / 7), OLD.lat)
      expect(chevrons[3]?.setPosition[1]?.[0]).toBeGreaterThan(
        chevrons[3]?.setPosition[0]?.[0] ?? 0,
      )
      expect(chevrons[3]?.setPosition).toHaveLength(2)
    })

    it('caps the chevron count on a very long segment', async () => {
      const far = { id: 7, name: 'Home', lng: 116.99, lat: 39.9, radius: 300 }
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: far, fenceFrom: OLD, editing: true })
      await flush()

      expect(flowMarkerCalls(fake.calls, '#6b6b6c')).toHaveLength(32)
    })

    it('renders and flows a single chevron for a very short segment', async () => {
      const near = { id: 7, name: 'Home', lng: 116.4, lat: 39.91, radius: 300 }
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(0)
      mountMapCanvas({ fence: near, fenceFrom: OLD, editing: true })
      await flush()
      await nextTick()
      nowSpy.mockRestore()

      const chevrons = flowMarkerCalls(fake.calls, '#6b6b6c')
      expect(chevrons).toHaveLength(1)
      expectPoint(chevrons[0]?.position, OLD.lng, OLD.lat)
      expect(flowFrames.size).toBe(1)

      flowFrames.get(1)?.(150)
      expectPoint(
        chevrons[0]?.setPosition[0],
        OLD.lng + (near.lng - OLD.lng) * 0.5,
        OLD.lat + (near.lat - OLD.lat) * 0.5,
      )
    })

    it('recreates the chevrons for a new pick without a second animation loop', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const { fence } = mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      const first = flowMarkerCalls(fake.calls, '#6b6b6c')
      expect(first).toHaveLength(7)

      fence.value = { id: 7, name: 'Home', lng: 116.42, lat: 39.92, radius: 300 }
      await flush()
      await nextTick()

      expect(flowMarkerCalls(fake.calls, '#6b6b6c')).toHaveLength(10)
      const removed = fake.calls.removes.flat()
      for (const chevron of first) expect(removed).toContain(chevron.markerRef)
      expect(flowFrames.size).toBe(1)
    })
  })

  describe('高亮主色', () => {
    it('builds the primary underlay with white rollers and the primary radius members', async () => {
      setStoredScheme('primary')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const underlays = connectorLineCalls(fake.calls, NEW)
      expect(underlays).toHaveLength(1)
      expect(underlays[0]?.options.strokeColor).toBe('#54b893')
      expect(underlays[0]?.options.strokeWeight).toBe(6)
      expect(underlays[0]?.options.strokeOpacity).toBe(0.85)
      expect(underlays[0]?.options.strokeStyle).toBeUndefined()
      expect(underlays[0]?.options.showDir).toBeUndefined()

      const rollers = flowMarkerCalls(fake.calls, '#ffffff')
      expect(rollers).toHaveLength(7)
      for (const [index, roller] of rollers.entries()) {
        expect(roller.bubble).toBe(false)
        expect(roller.zIndex).toBe(131)
        expect(markerElement(roller).style.width).toBe('10px')
        expect(markerElement(roller).style.transform).toBe('rotate(0deg)')
        expectPoint(roller.position, OLD.lng + (NEW.lng - OLD.lng) * (index / 7), OLD.lat)
      }
      expect(flowMarkerCalls(fake.calls, '#6b6b6c')).toHaveLength(0)
      expect(flowFrames.size).toBe(1)

      const scale = radiusLineFor(fake.calls, NEW)
      expect(scale?.options.strokeColor).toBe('#54b893')
      expect(scale?.options.strokeWeight).toBe(3)
      expect(scale?.options.strokeStyle).toBeUndefined()

      const label = radiusLabelCall(fake.calls, '300 m')
      expect(markerElement(label).style.cssText).toContain('var(--color-primary)')
      expect(markerElement(label).style.color).toBe('rgb(255, 255, 255)')
    })

    it('rolls the white markers toward the new centre across rAF frames', async () => {
      setStoredScheme('primary')
      const nowSpy = vi.spyOn(performance, 'now').mockReturnValue(0)
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      await nextTick()
      nowSpy.mockRestore()

      const rollers = flowMarkerCalls(fake.calls, '#ffffff')
      flowFrames.get(1)?.(150)

      expectPoint(rollers[0]?.setPosition[0], OLD.lng + (NEW.lng - OLD.lng) * (0.5 / 7), OLD.lat)
      expectPoint(rollers[6]?.setPosition[0], OLD.lng + (NEW.lng - OLD.lng) * (6.5 / 7), OLD.lat)
    })
  })

  describe('极简细线', () => {
    it('builds the thin dashed connector, the thin dark scale line and the halo label', async () => {
      setStoredScheme('minimal')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const lines = connectorLineCalls(fake.calls, NEW)
      expect(lines).toHaveLength(1)
      expect(lines[0]?.options.strokeColor).toBe('#6b6b6c')
      expect(lines[0]?.options.strokeWeight).toBe(1.5)
      expect(lines[0]?.options.strokeStyle).toBe('dashed')
      expect(lines[0]?.options.strokeDasharray).toEqual([6, 6])
      expect(flowMarkerCalls(fake.calls, '#ffffff')).toHaveLength(0)
      expect(flowFrames.size).toBe(0)

      const scale = radiusLineFor(fake.calls, NEW)
      expect(scale?.options.strokeColor).toBe('#4d4d4f')
      expect(scale?.options.strokeWeight).toBe(1.5)
      expect(scale?.options.strokeStyle).toBe('dashed')

      const pill = markerElement(radiusLabelCall(fake.calls, '300 m'))
      expect(pill.style.background).toBe('')
      expect(pill.style.padding).toBe('')
      expect(pill.style.cssText).toContain('var(--color-text-secondary)')
      expect((pill.style.textShadow.match(/rgb\(255, 255, 255\)/g) ?? []).length).toBe(4)
      expect(pill.style.pointerEvents).toBe('none')
    })
  })

  describe('深底浮层', () => {
    it('builds the dark underlay with white rollers and the elevated dark pill', async () => {
      setStoredScheme('dark-float')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const underlays = connectorLineCalls(fake.calls, NEW)
      expect(underlays).toHaveLength(1)
      expect(underlays[0]?.options.strokeColor).toBe('#2b2f33')
      expect(underlays[0]?.options.strokeWeight).toBe(6)
      expect(underlays[0]?.options.strokeStyle).toBeUndefined()

      const rollers = flowMarkerCalls(fake.calls, '#ffffff')
      expect(rollers).toHaveLength(7)
      expect(flowFrames.size).toBe(1)

      const scale = radiusLineFor(fake.calls, NEW)
      expect(scale?.options.strokeColor).toBe('#ffffff')
      expect(scale?.options.strokeWeight).toBe(2)
      expect(scale?.options.strokeStyle).toBeUndefined()

      const pill = markerElement(radiusLabelCall(fake.calls, '300 m'))
      expect(pill.style.background).toBe('rgb(30, 30, 30)')
      expect(pill.style.color).toBe('rgb(255, 255, 255)')
      expect(pill.style.border).toBe('1px solid rgba(255, 255, 255, 0.12)')
    })
  })

  describe('switching', () => {
    it('tears down the connector and radius members and rebuilds them in the chosen scheme', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      const lines = connectorLineCalls(fake.calls, NEW)
      const scaleLine = radiusLineFor(fake.calls, NEW)
      const label = radiusLabelCall(fake.calls, '300 m')
      const handle = radiusHandleCall(fake.calls)
      expect(lines).toHaveLength(2)
      expect(scaleLine).toBeDefined()
      expect(label).toBeDefined()
      expect(handle).toBeDefined()

      clickSchemeOption('流动箭头')
      await nextTick()

      const removed = fake.calls.removes.flat()
      for (const line of lines) expect(removed).toContain(line.polylineRef)
      expect(removed).toContain(scaleLine?.polylineRef)
      expect(removed).toContain(label?.markerRef)
      expect(removed).toContain(handle?.markerRef)

      expect(connectorLineCalls(fake.calls, NEW)).toHaveLength(2)
      const chevrons = flowMarkerCalls(fake.calls, '#6b6b6c')
      expect(chevrons).toHaveLength(7)
      expect(flowFrames.size).toBe(1)
      const rebuiltScale = radiusLineFor(fake.calls, NEW)
      expect(rebuiltScale?.polylineRef).not.toBe(scaleLine?.polylineRef)
      expect(rebuiltScale?.options.strokeStyle).toBe('dashed')
      expect(radiusLabelCallCount(fake.calls, '300 m')).toBe(2)
      const rebuiltHandle = radiusHandleCall(fake.calls)
      expect(rebuiltHandle?.markerRef).not.toBe(handle?.markerRef)
      expect(
        switcherButtons()
          .find((b) => b.textContent?.trim() === '流动箭头')
          ?.getAttribute('aria-pressed'),
      ).toBe('true')
    })

    it('keeps the fence circle and the centre marker across a scheme switch', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      expect(fake.calls.circleCalls).toHaveLength(2)
      const centre = centreMarkerCalls(fake.calls).at(-1)
      expect(centre).toBeDefined()

      clickSchemeOption('高亮主色')
      await nextTick()

      expect(fake.calls.circleCalls).toHaveLength(2)
      expect(centreMarkerCalls(fake.calls)).toHaveLength(1)
      expect(fake.calls.removes.flat()).not.toContain(centre?.markerRef)
      expect(radiusLineFor(fake.calls, NEW)?.options.strokeWeight).toBe(3)
    })

    it('swaps schemes twice leaving only the newest members', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      const defaultLines = connectorLineCalls(fake.calls, NEW)

      clickSchemeOption('高亮主色')
      await nextTick()
      const primaryUnderlay = connectorLineCalls(fake.calls, NEW).at(-1)?.polylineRef
      const rollers = flowMarkerCalls(fake.calls, '#ffffff')
      expect(rollers).toHaveLength(7)

      clickSchemeOption('极简细线')
      await nextTick()

      const removed = fake.calls.removes.flat()
      for (const line of defaultLines) expect(removed).toContain(line.polylineRef)
      expect(removed).toContain(primaryUnderlay)
      for (const roller of rollers) expect(removed).toContain(roller.markerRef)
      const lines = connectorLineCalls(fake.calls, NEW)
      expect(lines).toHaveLength(4)
      expect(lines.at(-1)?.options.strokeStyle).toBe('dashed')
      expect(lines.at(-1)?.options.strokeWeight).toBe(1.5)
      expect(radiusLineFor(fake.calls, NEW)?.options.strokeColor).toBe('#4d4d4f')
      expect(flowFrames.size).toBe(0)
      expect(
        switcherButtons()
          .find((b) => b.textContent?.trim() === '极简细线')
          ?.getAttribute('aria-pressed'),
      ).toBe('true')
    })

    it('persists the chosen scheme and restores it on the next mount', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      clickSchemeOption('高亮主色')
      expect(window.localStorage.getItem('fence-map-scheme')).toBe('primary')

      active?.app.unmount()
      active?.host.remove()
      active = null

      const second = createFakeAmap()
      loadAMapMock.mockResolvedValue(second.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const underlays = connectorLineCalls(second.calls, NEW)
      expect(underlays[0]?.options.strokeColor).toBe('#54b893')
      expect(flowMarkerCalls(second.calls, '#ffffff')).toHaveLength(7)
      expect(flowFrames.size).toBe(1)
    })

    it('relabels the radius label in place with the active scheme pill after a switch', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const { fence } = mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      clickSchemeOption('高亮主色')
      await nextTick()
      const markersBefore = fake.calls.markers.length

      fence.value = { ...NEW, radius: 400 }
      await flush()
      await nextTick()

      expect(fake.calls.markers).toHaveLength(markersBefore)
      const label = radiusLabelCall(fake.calls, '400 m')
      expect(label).toBeDefined()
      expect(markerElement(label).style.cssText).toContain('var(--color-primary)')
      expect(markerElement(label).style.color).toBe('rgb(255, 255, 255)')
    })

    it('shows the switcher only while the flow is pending and labels the five schemes', async () => {
      setStoredScheme('flow')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const { fenceFrom } = mountMapCanvas({ fence: NEW, editing: true })
      await flush()

      expect(active!.host.querySelector('.fence-conn-switcher')).toBeNull()

      fenceFrom.value = OLD
      await flush()
      await nextTick()

      const labels = switcherButtons().map((button) => button.textContent?.trim())
      expect(labels).toEqual(SCHEME_LABELS)
      expect(
        switcherButtons()
          .find((b) => b.textContent?.trim() === '流动箭头')
          ?.getAttribute('aria-pressed'),
      ).toBe('true')
    })

    it('keeps long-press picking working while the switcher is visible', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const { picks } = mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      const container = mapContainer()
      expect(active!.host.querySelector('.fence-conn-switcher')).not.toBeNull()
      const expected = pickAt(fake.calls, 100, 100)

      vi.useFakeTimers()
      try {
        clickMap(container, 'mousedown', 100, 100)
        vi.advanceTimersByTime(550)
        expect(picks).toEqual([expected])
        expect(active!.host.querySelector('.fence-conn-switcher')).not.toBeNull()
      } finally {
        vi.useRealTimers()
      }
    })

    it('drops the connector and radius members and the switcher with the pending pick', async () => {
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      const { fence, fenceFrom } = mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      const lines = connectorLineCalls(fake.calls, NEW)
      const scaleLine = radiusLineFor(fake.calls, NEW)
      const handle = radiusHandleCall(fake.calls)
      expect(lines).toHaveLength(2)
      expect(scaleLine).toBeDefined()
      expect(handle).toBeDefined()

      fence.value = { id: 7, name: 'Home', lng: OLD.lng, lat: OLD.lat, radius: OLD.radius }
      fenceFrom.value = null
      await flush()
      await nextTick()

      const removed = fake.calls.removes.flat()
      for (const line of lines) expect(removed).toContain(line.polylineRef)
      expect(removed).toContain(scaleLine?.polylineRef)
      expect(removed).toContain(handle?.markerRef)
      expect(flowFrames.size).toBe(0)
      expect(active!.host.querySelector('.fence-conn-switcher')).toBeNull()
    })

    it('cancels the flow frame and the switcher on unmount', async () => {
      setStoredScheme('flow')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()
      expect(flowFrames.size).toBe(1)

      active?.app.unmount()
      await flush()

      expect(flowFrames.size).toBe(0)
    })
  })

  describe('localStorage migration', () => {
    it('maps every legacy connector style to its scheme, persists it and clears the legacy key', async () => {
      const cases = [
        { legacy: 'texture-arrows', scheme: 'nav-gray', lines: 2, chevrons: 0 },
        { legacy: 'flow-chevrons', scheme: 'flow', lines: 0, chevrons: 7 },
        { legacy: 'static-dash', scheme: 'minimal', lines: 1, chevrons: 0 },
        { legacy: 'roll-arrows', scheme: 'flow', lines: 0, chevrons: 7 },
      ]
      for (const item of cases) {
        setStoredLegacyStyle(item.legacy)
        const fake = createFakeAmap()
        loadAMapMock.mockResolvedValue(fake.amap)
        mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
        await flush()

        expect(window.localStorage.getItem('fence-map-scheme')).toBe(item.scheme)
        expect(window.localStorage.getItem('fence-conn-style')).toBeNull()
        expect(connectorLineCalls(fake.calls, NEW)).toHaveLength(item.lines)
        expect(flowMarkerCalls(fake.calls, '#6b6b6c')).toHaveLength(item.chevrons)

        active?.app.unmount()
        active?.host.remove()
        active = null
        window.localStorage.removeItem('fence-map-scheme')
      }
    })

    it('falls back to the default scheme when the stored scheme is invalid', async () => {
      setStoredScheme('bogus-scheme')
      const fake = createFakeAmap()
      loadAMapMock.mockResolvedValue(fake.amap)
      mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
      await flush()

      const lines = connectorLineCalls(fake.calls, NEW)
      expect(lines).toHaveLength(2)
      expect(lines[1]?.options.showDir).toBe(true)
      expect(flowMarkerCalls(fake.calls, '#ffffff')).toHaveLength(0)
    })
  })

  it('draws the radius scale lines dashed and the connector lines solid while pending', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: NEW, fenceFrom: OLD, editing: true })
    await flush()

    expect(fake.calls.polylineCalls).toHaveLength(4)
    const scaleLines = fake.calls.polylineCalls.filter(
      (call) => call.options.strokeStyle === 'dashed',
    )
    expect(scaleLines).toHaveLength(2)
    for (const call of scaleLines) {
      expect(call.options.strokeColor).toBe('#6b6b6c')
      expect(call.options.strokeWeight).toBe(2)
    }
    const connector = connectorLineCalls(fake.calls, NEW)
    expect(connector).toHaveLength(2)
    expect(connector[0]?.options.strokeStyle).toBeUndefined()
    expect(connector[1]?.options.showDir).toBe(true)
  })
})

describe('MapCanvas old fence radius', () => {
  const OLD = { lng: 116.39, lat: 39.9, radius: 500 }

  function oldRadiusLineCall(calls: FakeAmapCalls): PolylineCall | undefined {
    const edge = eastEdgePoint(OLD, OLD.radius)
    return calls.polylineCalls.find(
      (call) =>
        call.options.path?.[1]?.[0] === edge.lng && call.options.path?.[1]?.[1] === edge.lat,
    )
  }

  function oldTickMarkerCount(calls: FakeAmapCalls): number {
    return calls.markers.filter(
      (marker) =>
        marker.position[0] === OLD.lng &&
        marker.position[1] === OLD.lat &&
        marker.content instanceof HTMLElement &&
        marker.content.style.width === '2px',
    ).length
  }

  it('draws the old fence radius label in the neutral family while pending', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    mountMapCanvas({ fence: FENCE, fenceFrom: OLD, editing: true })
    await flush()

    const line = oldRadiusLineCall(fake.calls)
    expect(line?.options.strokeColor).toBe('#6b6b6c')
    expect(line?.options.strokeStyle).toBe('dashed')
    expect(line?.options.path).toEqual([
      [OLD.lng, OLD.lat],
      [eastEdgePoint(OLD, OLD.radius).lng, eastEdgePoint(OLD, OLD.radius).lat],
    ])

    expect(oldTickMarkerCount(fake.calls)).toBe(0)

    const label = radiusLabelCall(fake.calls, '500 m')
    expect(label?.position).toEqual([
      eastEdgePoint(OLD, OLD.radius / 2).lng,
      eastEdgePoint(OLD, OLD.radius / 2).lat,
    ])
    expect(markerElement(label).style.cssText).toContain('var(--color-surface-muted)')
    expect(markerElement(label).style.cssText).toContain('var(--color-text-secondary)')
  })

  it('drops the old fence radius overlays with the pending pick', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { fence, fenceFrom } = mountMapCanvas({ fence: FENCE, fenceFrom: OLD, editing: true })
    await flush()

    const line = oldRadiusLineCall(fake.calls)
    const label = radiusLabelCall(fake.calls, '500 m')
    expect(line).toBeDefined()
    expect(label).toBeDefined()
    expect(oldTickMarkerCount(fake.calls)).toBe(0)

    fenceFrom.value = null
    fence.value = { id: 7, name: 'Home', lng: OLD.lng, lat: OLD.lat, radius: OLD.radius }
    await flush()
    await nextTick()

    expect(fake.calls.removes.flat()).toContain(line?.polylineRef)
    expect(fake.calls.removes.flat()).toContain(label?.markerRef)
  })
})
