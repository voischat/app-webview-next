import bbox from '@turf/bbox'
import distance from '@turf/distance'
import { earthRadius, featureCollection, point } from '@turf/helpers'
import type { AMapPoint } from '~/composables/useAMap'

const WGS84_SEMI_MAJOR = 6378245
const WGS84_ECC_SQUARED = 0.006693421622965943
const HALF_EARTH_CIRCUMFERENCE_M = Math.PI * earthRadius

export function distanceMeters(a: AMapPoint, b: AMapPoint): number {
  const meters = distance(point([a.lng, a.lat]), point([b.lng, b.lat]), { units: 'meters' })
  return Number.isNaN(meters) ? HALF_EARTH_CIRCUMFERENCE_M : meters
}

export function boundsOf(points: AMapPoint[]): [number, number, number, number] {
  const [west, south, east, north] = bbox(
    featureCollection(points.map((one) => point([one.lng, one.lat]))),
  )
  return [west!, south!, east!, north!]
}

export function circleBounds(circle: {
  lng: number
  lat: number
  radius: number
}): [number, number, number, number] {
  const dLat = circle.radius / 111_320
  const dLng = dLat / Math.max(Math.cos((circle.lat * Math.PI) / 180), 1e-6)
  return [circle.lng - dLng, circle.lat - dLat, circle.lng + dLng, circle.lat + dLat]
}

function transformLat(x: number, y: number): number {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  ret += ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3
  ret += ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) * 2) / 3
  return ret
}

function transformLng(x: number, y: number): number {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  ret += ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3
  ret += ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3
  ret += ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) * 2) / 3
  return ret
}

export function wgs84ToGcj02(lng: number, lat: number) {
  let dLat = transformLat(lng - 105, lat - 35)
  let dLng = transformLng(lng - 105, lat - 35)
  const radLat = (lat / 180) * Math.PI
  let magic = Math.sin(radLat)
  magic = 1 - WGS84_ECC_SQUARED * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat =
    (dLat * 180) / (((WGS84_SEMI_MAJOR * (1 - WGS84_ECC_SQUARED)) / (magic * sqrtMagic)) * Math.PI)
  dLng = (dLng * 180) / ((WGS84_SEMI_MAJOR / sqrtMagic) * Math.cos(radLat) * Math.PI)
  return { lng: lng + dLng, lat: lat + dLat }
}
