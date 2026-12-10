import type {
  AMapApi,
  AMapBounds,
  AMapCircle,
  AMapClickEvent,
  AMapControl,
  AMapGeocoder,
  AMapMap,
  AMapMapEvent,
  AMapMarker,
  AMapMassClickEvent,
  AMapMassData,
  AMapMassMarks,
  AMapOverlay,
  AMapPixel,
  AMapPoint,
  AMapSize,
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
  clickHandlers: ((event?: AMapClickEvent) => void)[]
  markerRef: AMapMarker
}

/** What one FakeCircle did; tests invoke the handlers the component registered. */
export interface CircleCall {
  options: ConstructorParameters<AMapApi['Circle']>[0]
  clickHandlers: ((event?: AMapClickEvent) => void)[]
}

/** What one FakeMassMarks did; tests invoke the tap handlers it registered. */
export interface MassMarksCall {
  data: AMapMassData[]
  options: ConstructorParameters<AMapApi['MassMarks']>[1]
  clickHandlers: ((event?: AMapMassClickEvent) => void)[]
  /** Whether setMap last received a map; the layer ignores map.add/map.remove. */
  attached: boolean
}

/** Recorded AMap interactions, shared by the fakes in `createFakeAmap`. */
export interface FakeAmapCalls {
  maps: AMapMap[]
  adds: AMapOverlay[][]
  removes: AMapOverlay[][]
  markers: MarkerCall[]
  massMarks: MassMarksCall[]
  circleCalls: CircleCall[]
  /** Each `setFitView` call's overlay list, in call order. */
  fits: AMapOverlay[][]
  /** Each `setFitView` call's avoid padding, in call order. */
  fitAvoids: number[][]
  circles: number
  polylines: number
  /** Every camera move in order; tests read the last one after a tap. */
  setCenters: [number, number][]
  /** Every zoom-and-centre move, in call order. */
  zoomCenters: { zoom: number; center: [number, number] }[]
  /** Every bounds fit, in call order. */
  bounds: { southWest: [number, number]; northEast: [number, number]; avoid: number[] }[]
  /** How many maps were destroyed. */
  destroys: number
  /** Handlers registered on the map itself, by event name. */
  mapHandlers: Record<string, ((event?: AMapClickEvent) => void)[]>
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

/** The fake map's flat scale: one degree of longitude or latitude spans this many pixels at `BASE_ZOOM`. */
export const PIXELS_PER_DEGREE = 1000
/** The zoom the fake map's projection is calibrated at; each level doubles the scale. */
const BASE_ZOOM = 14

/** A flat map around its latest centre, so pixel shifts turn into camera targets. */
class FakeMap implements AMapMap {
  private center: [number, number]
  private zoom: number
  constructor(_container?: HTMLElement, options?: { center?: [number, number]; zoom?: number }) {
    this.center = options?.center ?? [0, 0]
    this.zoom = options?.zoom ?? BASE_ZOOM
  }
  private get scale(): number {
    return PIXELS_PER_DEGREE * 2 ** (this.zoom - BASE_ZOOM)
  }
  on(
    event: 'click' | 'mapmove' | 'zoomchange' | 'dragstart',
    handler: (event: AMapMapEvent) => void,
  ): void {
    if (!activeCalls) return
    ;(activeCalls.mapHandlers[event] ??= []).push((clickEvent) =>
      handler({ lnglat: { lng: 0, lat: 0 }, ...clickEvent }),
    )
  }
  lngLatToContainer(lnglat: [number, number]): AMapPixel {
    return new FakePixel(
      (lnglat[0] - this.center[0]) * this.scale,
      (this.center[1] - lnglat[1]) * this.scale,
    )
  }
  containerToLngLat(pixel: AMapPixel): AMapPoint {
    return {
      lng: this.center[0] + pixel.getX() / this.scale,
      lat: this.center[1] - pixel.getY() / this.scale,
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
  getZoom(): number {
    return this.zoom
  }
  setZoomAndCenter(zoom: number, center: [number, number]): void {
    this.zoom = zoom
    this.center = center
    activeCalls?.zoomCenters.push({ zoom, center })
  }
  setBounds(bounds: AMapBounds, _immediately?: boolean, avoid?: number[]): void {
    activeCalls?.bounds.push({
      southWest: bounds.getSouthWest(),
      northEast: bounds.getNorthEast(),
      avoid: avoid ?? [],
    })
  }
  setFitView(overlays?: AMapOverlay[], _immediately?: boolean, avoid?: number[]): void {
    activeCalls?.fits.push(overlays ?? [])
    activeCalls?.fitAvoids.push(avoid ?? [])
  }
  zoomIn(): void {}
  zoomOut(): void {}
  destroy(): void {
    if (activeCalls) activeCalls.destroys += 1
  }
}

class FakeBounds implements AMapBounds {
  private southWest: [number, number]
  private northEast: [number, number]
  constructor(southWest: [number, number], northEast: [number, number]) {
    this.southWest = southWest
    this.northEast = northEast
  }
  getSouthWest(): [number, number] {
    return this.southWest
  }
  getNorthEast(): [number, number] {
    return this.northEast
  }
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
  on(_event: 'click', handler: (event?: AMapClickEvent) => void): void {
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

/** Circle stand-in; the call log keeps its options and click handlers. */
class FakeCircle implements AMapCircle {
  call: CircleCall
  constructor(options: ConstructorParameters<AMapApi['Circle']>[0]) {
    this.call = { options, clickHandlers: [] }
    if (activeCalls) {
      activeCalls.circles += 1
      activeCalls.circleCalls.push(this.call)
    }
  }
  on(_event: 'click', handler: (event?: AMapClickEvent) => void): void {
    this.call.clickHandlers.push(handler)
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

class FakeSize implements AMapSize {
  private width: number
  private height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }
  getWidth(): number {
    return this.width
  }
  getHeight(): number {
    return this.height
  }
}

/** Mass-marks stand-in; keeps its data and tap handlers for the tests. */
class FakeMassMarks implements AMapMassMarks {
  call: MassMarksCall
  constructor(data: AMapMassData[], options: ConstructorParameters<AMapApi['MassMarks']>[1]) {
    this.call = { data, options, clickHandlers: [], attached: false }
    activeCalls?.massMarks.push(this.call)
  }
  on(_event: 'click', handler: (event?: AMapMassClickEvent) => void): void {
    this.call.clickHandlers.push(handler)
  }
  setMap(map: AMapMap | null): void {
    this.call.attached = map != null
  }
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
    massMarks: [],
    circleCalls: [],
    fits: [],
    fitAvoids: [],
    circles: 0,
    polylines: 0,
    setCenters: [],
    zoomCenters: [],
    bounds: [],
    destroys: 0,
    mapHandlers: {},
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
      MassMarks: FakeMassMarks,
      Pixel: FakePixel,
      Size: FakeSize,
      Bounds: FakeBounds,
      Scale: FakeScale,
      ToolBar: FakeScale,
      Geocoder: FakeGeocoder,
    } satisfies AMapApi,
    calls,
  }
}
