// @vitest-environment jsdom
import type {
  AMapApi,
  AMapControl,
  AMapGeocoder,
  AMapMap,
  AMapMarker,
  AMapOverlay,
  AMapPixel,
  AMapPoint,
} from '~/composables/useAMap'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import type { TrackMapPoint } from '~/utils/track'
import MapCanvas from './MapCanvas.vue'

// MapCanvas only needs the loader to resolve; the real SDK (and its script
// injection) stays out of jsdom entirely.
const loadAMapMock = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useAMap', async () => {
  const { useAMap } = await import('~/composables/useAMap')
  return { useAMap: () => ({ ...useAMap(), loadAMap: loadAMapMock }) }
})

/** What one FakeMarker did; the doubles below record into it as they run. */
interface MarkerCall {
  title: string
  position: [number, number]
  content?: string | HTMLElement
  bubble: boolean
  setPosition: [number, number][]
  markerRef: AMapMarker
}

/** Recorded AMap interactions, shared by the fakes in `createFakeAmap`. */
interface FakeAmapCalls {
  maps: FakeMap[]
  adds: AMapOverlay[][]
  removes: AMapOverlay[][]
  markers: MarkerCall[]
  circles: number
  polylines: number
}

class FakePixel implements AMapPixel {
  x: number
  y: number
  constructor(x: number, y: number) {
    this.x = x
    this.y = y
  }
  getX(): number {
    return this.x
  }
  getY(): number {
    return this.y
  }
}

class FakeMap implements AMapMap {
  on(): void {}
  lngLatToContainer(): AMapPixel {
    return new FakePixel(0, 0)
  }
  containerToLngLat(): AMapPoint {
    return { lng: 0, lat: 0 }
  }
  addControl(_control: AMapControl): void {}
  add(overlays: AMapOverlay | AMapOverlay[]): void {
    activeCalls?.adds.push(Array.isArray(overlays) ? overlays : [overlays])
  }
  remove(overlays: AMapOverlay | AMapOverlay[]): void {
    activeCalls?.removes.push(Array.isArray(overlays) ? overlays : [overlays])
  }
  setCenter(): void {}
  setFitView(): void {}
  zoomIn(): void {}
  zoomOut(): void {}
  destroy(): void {}
}

class FakeMarker implements AMapMarker {
  call: MarkerCall
  constructor(options: {
    title?: string
    position: [number, number]
    content?: string | HTMLElement
    bubble?: boolean
  }) {
    this.call = {
      title: options.title ?? '',
      position: options.position,
      content: options.content,
      bubble: options.bubble ?? false,
      setPosition: [],
      markerRef: this,
    }
    activeCalls?.markers.push(this.call)
  }
  on(_event: 'click', _handler: () => void): void {}
  setContent(_content: string): void {}
  setOptions(_options: { zIndex?: number }): void {}
  setPosition(position: [number, number]): void {
    this.call.setPosition.push(position)
  }
  setMap(_map: AMapMap | null): void {}
}

/** Circle stand-in; only the count matters to the tests. */
class FakeCircle implements AMapOverlay {
  constructor(_options: ConstructorParameters<AMapApi['Circle']>[0]) {
    if (activeCalls) activeCalls.circles += 1
  }
  setMap(_map: AMapMap | null): void {}
}

/** Polyline stand-in; only the count matters to the tests. */
class FakePolyline implements AMapOverlay {
  constructor(_options: ConstructorParameters<AMapApi['Polyline']>[0]) {
    if (activeCalls) activeCalls.polylines += 1
  }
  setMap(_map: AMapMap | null): void {}
}

class FakeScale implements AMapControl {
  addTo(_map: AMapMap): void {}
}

class FakeGeocoder implements AMapGeocoder {
  getAddress(
    _lnglat: [number, number],
    _callback: (status: string, result: { regeocode?: { formattedAddress?: string } }) => void,
  ): void {}
}

/** The log the constructor doubles above record into; set per test. */
let activeCalls: FakeAmapCalls | null = null

function createFakeAmap() {
  const calls: FakeAmapCalls = {
    maps: [],
    adds: [],
    removes: [],
    markers: [],
    circles: 0,
    polylines: 0,
  }
  activeCalls = calls

  // The doubles are declared above the variable they use, so they read it at
  // call time; only this function ever creates a fake.
  const MapCtor: AMapApi['Map'] = class extends FakeMap {
    constructor() {
      super()
      calls.maps.push(this)
    }
  }

  return {
    amap: {
      Map: MapCtor,
      Marker: FakeMarker,
      Circle: FakeCircle,
      Polyline: FakePolyline,
      Pixel: FakePixel,
      Scale: FakeScale,
      ToolBar: FakeScale,
      Geocoder: FakeGeocoder,
    } satisfies AMapApi,
    calls,
  }
}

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

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  loadAMapMock.mockReset()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function mountMapCanvas(initial: {
  marker?: AMapPoint | null
  me?: AMapPoint | null
  track?: TrackMapPoint[]
  center?: AMapPoint
}) {
  const marker = shallowRef<AMapPoint | null>(initial.marker ?? null)
  const me = shallowRef<AMapPoint | null>(initial.me ?? null)
  const trackPoints = shallowRef<TrackMapPoint[] | undefined>(initial.track)
  // A literal in the render function would be a new object every render and
  // trip MapCanvas's deep overlay watcher; real pages pass a stable computed.
  const center = shallowRef<AMapPoint>(initial.center ?? { lng: 116.39, lat: 39.9 })
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(MapCanvas, {
        center: center.value,
        marker: marker.value,
        me: me.value,
        track: trackPoints.value ?? [],
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return { me, trackPoints }
}

describe('MapCanvas me marker', () => {
  it('creates the me marker at the fix position when a fix arrives', async () => {
    const fake = createFakeAmap()
    loadAMapMock.mockResolvedValue(fake.amap)
    const { me } = mountMapCanvas({ me: null, track })
    await flush()

    // The track dots exist; the viewer's dot does not until a fix arrives.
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
    // A GPS fix moves the dot only: no marker, overlay, or track redraw.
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
    // The redraw rebuilt the track overlays but never touched the viewer's dot.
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
    mountMapCanvas({ me: { lng: 121.47, lat: 31.23 }, track })
    await flush()

    expect(meMarkerCalls(fake.calls)[0]?.bubble).toBe(true)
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
})

/** The marker records whose title is the viewer-location string. */
function meMarkerCalls(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'My location')
}

function deviceMarkerCalls(calls: FakeAmapCalls): MarkerCall[] {
  return calls.markers.filter((marker) => marker.title === 'Device location')
}
