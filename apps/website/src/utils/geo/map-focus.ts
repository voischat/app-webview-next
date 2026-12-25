import type { AMapPoint } from '~/composables/useAMap'

export interface MapCircle {
  lng: number
  lat: number
  radius: number
}

export type MapFocus =
  | { kind: 'point'; point: AMapPoint }
  | { kind: 'circle'; circle: MapCircle }
  | { kind: 'points'; points: AMapPoint[] }

export function pointFocus(point: AMapPoint): MapFocus {
  return { kind: 'point', point: { lng: point.lng, lat: point.lat } }
}

export function circleFocus(circle: MapCircle): MapFocus {
  return { kind: 'circle', circle: { lng: circle.lng, lat: circle.lat, radius: circle.radius } }
}
