import { load as loadAMapSdk } from '@amap/amap-jsapi-loader'
import { computed, shallowRef } from 'vue'

export interface AMapPoint {
  lng: number
  lat: number
}

export interface AMapControl {
  addTo?: (map: AMapMap) => void
}

export interface AMapOverlay {
  setMap(map: AMapMap | null): void
}

export interface AMapClickEvent {
  originEvent?: Event
}

export interface AMapMarker extends AMapOverlay {
  on(event: 'click', handler: (event?: AMapClickEvent) => void): void
  setContent(content: string | HTMLElement): void
  setOptions(options: { zIndex?: number }): void
  setPosition(position: [number, number]): void
  hide(): void
  show(): void
}

export interface AMapCircle extends AMapOverlay {
  on(event: 'click', handler: (event?: AMapClickEvent) => void): void
  setRadius(radius: number): void
}

export interface AMapPolyline extends AMapOverlay {
  setPath(path: [number, number][]): void
  setOptions(options: { strokeOpacity?: number }): void
}

export interface AMapSize {
  getWidth(): number
  getHeight(): number
}

export interface AMapMassData {
  lnglat: [number, number]
  style: number
  index?: number
}

interface AMapMassStyle {
  url: string
  size: AMapSize
  anchor: AMapPixel
  zIndex?: number
}

export interface AMapMassClickEvent extends AMapClickEvent {
  data?: AMapMassData
}

export interface AMapMassMarks extends AMapOverlay {
  on(event: 'click', handler: (event?: AMapMassClickEvent) => void): void
}

export interface AMapMapEvent extends AMapClickEvent {
  lnglat: { lng: number; lat: number }
}

export interface AMapPixel {
  getX(): number
  getY(): number
}

interface AMapGeocodeResult {
  regeocode?: { formattedAddress?: string }
}

export interface AMapGeocoder {
  getAddress(
    lnglat: [number, number],
    callback: (status: string, result: AMapGeocodeResult) => void,
  ): void
}

export interface AMapBounds {
  getSouthWest(): [number, number]
  getNorthEast(): [number, number]
}

export interface AMapMap {
  on(event: 'click', handler: (event: AMapMapEvent) => void): void
  on(event: 'mapmove' | 'zoomchange' | 'zoomend' | 'dragstart', handler: () => void): void
  lngLatToContainer(lnglat: [number, number]): AMapPixel
  containerToLngLat(pixel: AMapPixel): AMapPoint
  addControl(control: AMapControl): void
  add(overlays: AMapOverlay | AMapOverlay[]): void
  remove(overlays: AMapOverlay | AMapOverlay[]): void
  getZoom(): number
  getZooms(): [number, number]
  setZooms(zooms: [number, number]): void
  setCenter(center: [number, number], immediately?: boolean, duration?: number): void
  setZoomAndCenter(
    zoom: number,
    center: [number, number],
    immediately?: boolean,
    duration?: number,
  ): void
  getFitZoomAndCenterByBounds(bounds: AMapBounds, avoid?: number[]): [number, AMapPoint]
  setBounds(bounds: AMapBounds, immediately?: boolean, avoid?: number[]): void
  setFitView(overlays?: AMapOverlay[], immediately?: boolean, padding?: number[]): void
  zoomIn(): void
  zoomOut(): void
  resize?(): void
  destroy(): void
}

interface AMapConstructorOptions {
  center?: [number, number]
  zoom?: number
  viewMode?: '2D' | '3D'
  resizeEnable?: boolean
  mapStyle?: string
}

interface AMapMarkerOptions {
  position: [number, number]
  title?: string
  content?: string | HTMLElement
  offset?: [number, number]
  zIndex?: number
  bubble?: boolean
}

interface AMapCircleOptions {
  center: [number, number]
  radius: number
  strokeColor: string
  strokeWeight: number
  fillColor: string
  fillOpacity?: number
  bubble?: boolean
}

interface AMapLineOptions {
  path: [number, number][]
  strokeColor: string
  strokeWeight: number
  strokeOpacity: number
  lineJoin: 'round'
  lineCap: 'round'
  strokeStyle?: 'solid' | 'dashed'
  strokeDasharray?: number[]
  showDir?: boolean
}

interface AMapMassOptions {
  zIndex?: number
  opacity?: number
  style: AMapMassStyle | AMapMassStyle[]
}

export interface AMapApi {
  Browser: { isWebGL: boolean }
  Map: new (container: HTMLElement, options: AMapConstructorOptions) => AMapMap
  Marker: new (options: AMapMarkerOptions) => AMapMarker
  Circle: new (options: AMapCircleOptions) => AMapCircle
  Polyline: new (options: AMapLineOptions) => AMapPolyline
  MassMarks: new (data: AMapMassData[], options: AMapMassOptions) => AMapMassMarks
  Pixel: new (x: number, y: number) => AMapPixel
  Size: new (width: number, height: number) => AMapSize
  Bounds: new (southWest: [number, number], northEast: [number, number]) => AMapBounds
  Scale: new () => AMapControl
  ToolBar: new (options?: { position?: string }) => AMapControl
  Geocoder: new (options?: { radius?: number }) => AMapGeocoder
}

const amapInstance = shallowRef<AMapApi | null>(null)
let loadingPromise: Promise<AMapApi> | null = null

export function useAMap() {
  async function loadAMap(): Promise<AMapApi> {
    if (amapInstance.value) return amapInstance.value
    if (loadingPromise) return loadingPromise

    const key = import.meta.env.VITE_AMAP_KEY
    const securityCode = import.meta.env.VITE_AMAP_SECURITY_CODE
    if (!key || !securityCode) throw new Error('AMap key is not configured')

    window.forceWebGL = true
    window._AMapSecurityConfig = { securityJsCode: securityCode }
    loadingPromise = loadAMapSdk({
      key,
      version: '2.0',
      plugins: ['AMap.Scale', 'AMap.ToolBar', 'AMap.Geocoder'],
    })
      .then((amap) => {
        // SAFETY: the loader resolves the documented AMap JSAPI constructor namespace.
        amapInstance.value = amap as AMapApi
        console.log('[map] webgl', amap.Browser.isWebGL)
        return amapInstance.value
      })
      .finally(() => {
        loadingPromise = null
      })

    return loadingPromise
  }

  async function reverseGeocode(point: AMapPoint): Promise<string> {
    const amap = await loadAMap()
    const geocoder = new amap.Geocoder({ radius: 500 })
    const maxAttempts = 5
    const retryBaseMs = 800
    let lastError = new Error('Reverse geocode failed')
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        return await new Promise<string>((resolve, reject) => {
          geocoder.getAddress([point.lng, point.lat], (status, result) => {
            const address = result?.regeocode?.formattedAddress
            if (status === 'complete' && address) resolve(address)
            else reject(new Error(`Reverse geocode failed: ${status}`))
          })
        })
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        console.warn(`[map] reverse geocode attempt ${attempt}/${maxAttempts} failed`)
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, retryBaseMs * 2 ** (attempt - 1)))
        }
      }
    }
    throw lastError
  }

  return {
    isLoaded: computed(() => amapInstance.value !== null),
    loadAMap,
    reverseGeocode,
  }
}

declare global {
  interface Window {
    forceWebGL?: boolean
    _AMapSecurityConfig?: {
      securityJsCode: string
    }
  }
}
