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
