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

/** What one FakeMarker did; the doubles below record into it as they run. */
export interface MarkerCall {
  title: string
  position: [number, number]
  content?: string | HTMLElement
  bubble: boolean
  /** The constructor zIndex; later changes land in `zIndexes`. */
  zIndex?: number
  /** Every zIndex handed to `setOptions`, in call order. */
  zIndexes: number[]
  setPosition: [number, number][]
  /** Tap handlers the component registered, invokable from a test. */
  clickHandlers: (() => void)[]
  markerRef: AMapMarker
}

/** Recorded AMap interactions, shared by the fakes in `createFakeAmap`. */
export interface FakeAmapCalls {
  maps: AMapMap[]
  adds: AMapOverlay[][]
  removes: AMapOverlay[][]
  markers: MarkerCall[]
  /** Each `setFitView` call's overlay list, in call order. */
  fits: AMapOverlay[][]
  /** Each `setFitView` call's avoid padding, in call order. */
  fitAvoids: number[][]
  circles: number
  polylines: number
  /** Every camera move in order; tests read the last one after a tap. */
  setCenters: [number, number][]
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

/** The fake map's flat scale: one degree of longitude or latitude spans this many pixels. */
export const PIXELS_PER_DEGREE = 1000

/** A flat map around its latest centre, so pixel shifts turn into camera targets. */
class FakeMap implements AMapMap {
  private center: [number, number]
  constructor(_container?: HTMLElement, options?: { center?: [number, number] }) {
    this.center = options?.center ?? [0, 0]
  }
  on(): void {}
  lngLatToContainer(lnglat: [number, number]): AMapPixel {
    return new FakePixel(
      (lnglat[0] - this.center[0]) * PIXELS_PER_DEGREE,
      (this.center[1] - lnglat[1]) * PIXELS_PER_DEGREE,
    )
  }
  containerToLngLat(pixel: AMapPixel): AMapPoint {
    return {
      lng: this.center[0] + pixel.getX() / PIXELS_PER_DEGREE,
      lat: this.center[1] - pixel.getY() / PIXELS_PER_DEGREE,
    }
  }
  addControl(_control: AMapControl): void {}
  add(overlays: AMapOverlay | AMapOverlay[]): void {
    activeCalls?.adds.push(Array.isArray(overlays) ? overlays : [overlays])
  }
  remove(overlays: AMapOverlay | AMapOverlay[]): void {
    activeCalls?.removes.push(Array.isArray(overlays) ? overlays : [overlays])
  }
  setCenter(center: [number, number]): void {
    this.center = center
    activeCalls?.setCenters.push(center)
  }
  setFitView(overlays?: AMapOverlay[], _immediately?: boolean, avoid?: number[]): void {
    activeCalls?.fits.push(overlays ?? [])
    activeCalls?.fitAvoids.push(avoid ?? [])
  }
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
    zIndex?: number
  }) {
    this.call = {
      title: options.title ?? '',
      position: options.position,
      content: options.content,
      bubble: options.bubble ?? false,
      zIndex: options.zIndex,
      zIndexes: [],
      setPosition: [],
      clickHandlers: [],
      markerRef: this,
    }
    activeCalls?.markers.push(this.call)
  }
  on(_event: 'click', handler: () => void): void {
    this.call.clickHandlers.push(handler)
  }
  setContent(_content: string): void {}
  setOptions(options: { zIndex?: number }): void {
    if (options.zIndex !== undefined) this.call.zIndexes.push(options.zIndex)
  }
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

/**
 * Builds an AMap namespace and the call log it records into, so a component
 * test can drive the map without the real SDK. One fake is live at a time; a
 * later call replaces the log older map instances were writing to.
 */
export function createFakeAmap() {
  const calls: FakeAmapCalls = {
    maps: [],
    adds: [],
    removes: [],
    markers: [],
    fits: [],
    fitAvoids: [],
    circles: 0,
    polylines: 0,
    setCenters: [],
  }
  activeCalls = calls

  // The doubles are declared above the variable they use, so they read it at
  // call time; only this function ever creates a fake.
  const MapCtor: AMapApi['Map'] = class extends FakeMap {
    constructor(...args: ConstructorParameters<AMapApi['Map']>) {
      super(...args)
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
