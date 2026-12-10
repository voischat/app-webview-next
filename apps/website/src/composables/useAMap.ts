// @env browser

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

/** The native event AMap wrapped; absent for programmatic dispatches. */
export interface AMapClickEvent {
  originEvent?: Event
}

export interface AMapMarker extends AMapOverlay {
  on(event: 'click', handler: (event?: AMapClickEvent) => void): void
  setContent(content: string): void
  /** The constructor zIndex is frozen at creation; selection must reapply it. */
  setOptions(options: { zIndex?: number }): void
  /** Moves the marker in place; GPS fixes reposition without recreating it. */
  setPosition(position: [number, number]): void
}

export interface AMapCircle extends AMapOverlay {
  on(event: 'click', handler: (event?: AMapClickEvent) => void): void
}

/** A point size in CSS pixels, as AMap's `Size` class carries it. */
export interface AMapSize {
  getWidth(): number
  getHeight(): number
}

/** One point in a mass-marks layer; `index` rides back on the tap event. */
export interface AMapMassData {
  lnglat: [number, number]
  style: number
  index?: number
}

export interface AMapMassStyle {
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

/** Container-relative pixel returned by `lngLatToContainer`. */
export interface AMapPixel {
  getX(): number
  getY(): number
}

export interface AMapGeocodeResult {
  regeocode?: { formattedAddress?: string }
}

/** The slice of AMap's Geocoder plugin this app calls. */
export interface AMapGeocoder {
  getAddress(
    lnglat: [number, number],
    callback: (status: string, result: AMapGeocodeResult) => void,
  ): void
}

/** A longitude/latitude rectangle the map can fit with `setBounds`. */
export interface AMapBounds {
  getSouthWest(): [number, number]
  getNorthEast(): [number, number]
}

export interface AMapMap {
  on(event: 'click', handler: (event: AMapMapEvent) => void): void
  on(event: 'mapmove' | 'zoomchange' | 'dragstart', handler: () => void): void
  lngLatToContainer(lnglat: [number, number]): AMapPixel
  containerToLngLat(pixel: AMapPixel): AMapPoint
  addControl(control: AMapControl): void
  add(overlays: AMapOverlay | AMapOverlay[]): void
  remove(overlays: AMapOverlay | AMapOverlay[]): void
  getZoom(): number
  setCenter(center: [number, number], immediately?: boolean, duration?: number): void
  setZoomAndCenter(
    zoom: number,
    center: [number, number],
    immediately?: boolean,
    duration?: number,
  ): void
  setBounds(bounds: AMapBounds, immediately?: boolean, avoid?: number[]): void
  setFitView(overlays?: AMapOverlay[], immediately?: boolean, padding?: number[]): void
  zoomIn(): void
  zoomOut(): void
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
  /** Inline HTML or DOM marker content; overrides the default pin when present. */
  content?: string | HTMLElement
  /** Pixel offset for custom content, [x, y] from top-left. */
  offset?: [number, number]
  zIndex?: number
  /** Let clicks on the marker reach the map instead of stopping at it. */
  bubble?: boolean
}

interface AMapCircleOptions {
  center: [number, number]
  radius: number
  strokeColor: string
  strokeWeight: number
  fillColor: string
  fillOpacity?: number
  /** Let clicks inside the disc reach the map instead of stopping at the circle. */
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
}

interface AMapMassOptions {
  zIndex?: number
  opacity?: number
  style: AMapMassStyle | AMapMassStyle[]
}

export interface AMapApi {
  Map: new (container: HTMLElement, options: AMapConstructorOptions) => AMapMap
  Marker: new (options: AMapMarkerOptions) => AMapMarker
  Circle: new (options: AMapCircleOptions) => AMapCircle
  Polyline: new (options: AMapLineOptions) => AMapOverlay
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

/**
 * Loads AMap once for all device-management map pages and keeps the SDK
 * instance opaque so Vue does not proxy the external map implementation.
 */
export function useAMap() {
  async function loadAMap(): Promise<AMapApi> {
    if (amapInstance.value) return amapInstance.value
    if (loadingPromise) return loadingPromise

    const key = import.meta.env.VITE_AMAP_KEY
    const securityCode = import.meta.env.VITE_AMAP_SECURITY_CODE
    if (!key || !securityCode) throw new Error('AMap key is not configured')

    window._AMapSecurityConfig = { securityJsCode: securityCode }
    loadingPromise = loadAMapSdk({
      key,
      version: '2.0',
      plugins: ['AMap.Scale', 'AMap.ToolBar', 'AMap.Geocoder'],
    })
      .then((amap) => {
        // SAFETY: the loader resolves the documented AMap JSAPI constructor namespace.
        amapInstance.value = amap as AMapApi
        return amapInstance.value
      })
      .finally(() => {
        loadingPromise = null
      })

    return loadingPromise
  }

  /**
   * Resolves a point to a street address through AMap's Geocoder plugin. The
   * fence stores coordinates only, so the address is display sugar: the caller
   * keeps the coordinates when the lookup fails (offline, plugin unavailable).
   */
  async function reverseGeocode(point: AMapPoint): Promise<string> {
    const amap = await loadAMap()
    const geocoder = new amap.Geocoder({ radius: 500 })
    return new Promise((resolve, reject) => {
      geocoder.getAddress([point.lng, point.lat], (status, result) => {
        const address = result?.regeocode?.formattedAddress
        if (status === 'complete' && address) resolve(address)
        else reject(new Error(`Reverse geocode failed: ${status}`))
      })
    })
  }

  return {
    isLoaded: computed(() => amapInstance.value !== null),
    loadAMap,
    reverseGeocode,
  }
}

declare global {
  interface Window {
    _AMapSecurityConfig?: {
      securityJsCode: string
    }
  }
}
