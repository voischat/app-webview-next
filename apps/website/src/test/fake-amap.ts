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
  AMapPolyline,
  AMapSize,
} from '~/composables/useAMap'

export interface MarkerCall {
  title: string
  position: [number, number]
  content?: string | HTMLElement
  contents: (string | HTMLElement)[]
  bubble: boolean
  zIndex?: number
  zIndexes: number[]
  setPosition: [number, number][]
  clickHandlers: ((event?: AMapClickEvent) => void)[]
  markerRef: AMapMarker
}

interface CircleCall {
  options: ConstructorParameters<AMapApi['Circle']>[0]
  setRadius: number[]
  clickHandlers: ((event?: AMapClickEvent) => void)[]
}

export interface PolylineCall {
  options: ConstructorParameters<AMapApi['Polyline']>[0]
  setPath: [number, number][][]
  setOptions: { strokeOpacity?: number }[]
  polylineRef: AMapPolyline
}

interface MassMarksCall {
  data: AMapMassData[]
  options: ConstructorParameters<AMapApi['MassMarks']>[1]
  clickHandlers: ((event?: AMapMassClickEvent) => void)[]
  attached: boolean
}

export interface FakeAmapCalls {
  maps: AMapMap[]
  adds: AMapOverlay[][]
  removes: AMapOverlay[][]
  markers: MarkerCall[]
  massMarks: MassMarksCall[]
  circleCalls: CircleCall[]
  polylineCalls: PolylineCall[]
  fits: AMapOverlay[][]
  fitAvoids: number[][]
  fitImmediate: boolean[]
  circles: number
  polylines: number
  setCenters: [number, number][]
  zoomCenters: { zoom: number; center: [number, number] }[]
  zoomRanges: [number, number][]
  bounds: { southWest: [number, number]; northEast: [number, number]; avoid: number[] }[]
  destroys: number
  resizes: number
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

const PIXELS_PER_DEGREE = 1000
const BASE_ZOOM = 14
const FAKE_MAP_WIDTH = 375
const FAKE_MAP_HEIGHT = 722

class FakeMap implements AMapMap {
  private center: [number, number]
  private zoom: number
  private zooms: [number, number] = [3, 20]
  constructor(_container?: HTMLElement, options?: { center?: [number, number]; zoom?: number }) {
    this.center = options?.center ?? [0, 0]
    this.zoom = options?.zoom ?? BASE_ZOOM
  }
  private get scale(): number {
    return PIXELS_PER_DEGREE * 2 ** (this.zoom - BASE_ZOOM)
  }
  on(
    event: 'click' | 'mapmove' | 'zoomchange' | 'zoomend' | 'dragstart',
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
  getZooms(): [number, number] {
    return this.zooms
  }
  setZooms(zooms: [number, number]): void {
    this.zooms = zooms
    activeCalls?.zoomRanges.push(zooms)
  }
  setZoomAndCenter(zoom: number, center: [number, number]): void {
    this.zoom = zoom
    this.center = center
    activeCalls?.zoomCenters.push({ zoom, center })
  }
  getFitZoomAndCenterByBounds(bounds: AMapBounds, avoid: number[] = []): [number, AMapPoint] {
    const [west, south] = bounds.getSouthWest()
    const [east, north] = bounds.getNorthEast()
    const [top = 0, bottom = 0, left = 0, right = 0] = avoid
    const width = FAKE_MAP_WIDTH - left - right
    const height = FAKE_MAP_HEIGHT - top - bottom
    const spanX = (east - west) * PIXELS_PER_DEGREE
    const spanY = (north - south) * PIXELS_PER_DEGREE
    const zoomX = spanX > 0 ? BASE_ZOOM + Math.log2(width / spanX) : Number.POSITIVE_INFINITY
    const zoomY = spanY > 0 ? BASE_ZOOM + Math.log2(height / spanY) : Number.POSITIVE_INFINITY
    return [Math.min(zoomX, zoomY), { lng: (west + east) / 2, lat: (south + north) / 2 }]
  }
  setBounds(bounds: AMapBounds, _immediately?: boolean, avoid?: number[]): void {
    activeCalls?.bounds.push({
      southWest: bounds.getSouthWest(),
      northEast: bounds.getNorthEast(),
      avoid: avoid ?? [],
    })
  }
  setFitView(overlays?: AMapOverlay[], immediately?: boolean, avoid?: number[]): void {
    activeCalls?.fits.push(overlays ?? [])
    activeCalls?.fitAvoids.push(avoid ?? [])
    activeCalls?.fitImmediate.push(immediately ?? false)
  }
  zoomIn(): void {}
  zoomOut(): void {}
  resize(): void {
    if (activeCalls) activeCalls.resizes += 1
  }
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
      contents: [],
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
  setContent(content: string | HTMLElement): void {
    this.call.contents.push(content)
    this.call.content = content
  }
  setOptions(options: { zIndex?: number }): void {
    if (options.zIndex !== undefined) this.call.zIndexes.push(options.zIndex)
  }
  setPosition(position: [number, number]): void {
    this.call.setPosition.push(position)
  }
  setMap(_map: AMapMap | null): void {}
  hide(): void {}
  show(): void {}
}

class FakeCircle implements AMapCircle {
  call: CircleCall
  constructor(options: ConstructorParameters<AMapApi['Circle']>[0]) {
    this.call = { options, setRadius: [], clickHandlers: [] }
    if (activeCalls) {
      activeCalls.circles += 1
      activeCalls.circleCalls.push(this.call)
    }
  }
  on(_event: 'click', handler: (event?: AMapClickEvent) => void): void {
    this.call.clickHandlers.push(handler)
  }
  setRadius(radius: number): void {
    this.call.setRadius.push(radius)
  }
  setMap(_map: AMapMap | null): void {}
}

class FakePolyline implements AMapPolyline {
  call: PolylineCall
  constructor(options: ConstructorParameters<AMapApi['Polyline']>[0]) {
    this.call = { options, setPath: [], setOptions: [], polylineRef: this }
    if (activeCalls) {
      activeCalls.polylines += 1
      activeCalls.polylineCalls.push(this.call)
    }
  }
  setPath(path: [number, number][]): void {
    this.call.setPath.push(path)
  }
  setOptions(options: { strokeOpacity?: number }): void {
    this.call.setOptions.push(options)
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

export interface FakeGeocoderResponse {
  status: string
  address?: string
}

let geocoderResponses: FakeGeocoderResponse[] | null = null
let lastGeocoderResponse: FakeGeocoderResponse | null = null

class FakeGeocoder implements AMapGeocoder {
  getAddress(
    _lnglat: [number, number],
    callback: (status: string, result: { regeocode?: { formattedAddress?: string } }) => void,
  ): void {
    if (!geocoderResponses) return
    const step = geocoderResponses.shift() ?? lastGeocoderResponse
    if (!step) return
    lastGeocoderResponse = step
    setTimeout(() => callback(step.status, { regeocode: { formattedAddress: step.address } }), 0)
  }
}

let activeCalls: FakeAmapCalls | null = null

export function createFakeAmap(webgl = true, geocoder: FakeGeocoderResponse[] | null = null) {
  geocoderResponses = geocoder
  lastGeocoderResponse = null
  const calls: FakeAmapCalls = {
    maps: [],
    adds: [],
    removes: [],
    markers: [],
    massMarks: [],
    circleCalls: [],
    fits: [],
    fitAvoids: [],
    fitImmediate: [],
    circles: 0,
    polylines: 0,
    polylineCalls: [],
    setCenters: [],
    zoomCenters: [],
    zoomRanges: [],
    bounds: [],
    destroys: 0,
    resizes: 0,
    mapHandlers: {},
  }
  activeCalls = calls

  const MapCtor: AMapApi['Map'] = class extends FakeMap {
    constructor(...args: ConstructorParameters<AMapApi['Map']>) {
      super(...args)
      calls.maps.push(this)
    }
  }

  return {
    amap: {
      Browser: { isWebGL: webgl },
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
