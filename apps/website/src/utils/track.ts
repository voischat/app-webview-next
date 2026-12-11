import type { AMapPoint } from '~/composables/useAMap'
import { distanceMeters, wgs84ToGcj02 } from '~/utils/coords'
import type { TrackPoint } from '~/utils/device-api'

export interface TrackMapPoint extends AMapPoint {
  rawLng: number
  rawLat: number
  radius: number
  coordType: 0 | 1
  time: string
}

export function toMapPoint(point: TrackPoint): AMapPoint {
  if (point.coordType === 1) return wgs84ToGcj02(point.lng, point.lat)
  return { lng: point.lng, lat: point.lat }
}

function timeOf(point: TrackMapPoint): number {
  return Date.parse(point.time.replace(' ', 'T'))
}

function speed(a: TrackMapPoint, b: TrackMapPoint): number {
  const seconds = (timeOf(b) - timeOf(a)) / 1000
  return seconds > 0 ? distanceMeters(a, b) / seconds : 0
}

function filterJumps(points: TrackMapPoint[]): TrackMapPoint[] {
  if (points.length < 3) return points
  const kept: TrackMapPoint[] = []
  for (let i = 0; i < points.length; i++) {
    const point = points[i]!
    const previous = points[i - 1]
    const next = points[i + 1]
    if (previous && next) {
      const inSpeed = speed(previous, point)
      const outSpeed = speed(point, next)
      const skipSpeed = speed(previous, next)
      if (inSpeed > 100 && outSpeed > 100 && skipSpeed <= 100) continue
    }
    kept.push(point)
  }
  return kept
}

export function buildDayTrack(points: TrackPoint[]): TrackMapPoint[] {
  return filterJumps(
    points.map((point) => ({
      ...toMapPoint(point),
      rawLng: point.lng,
      rawLat: point.lat,
      radius: point.radius,
      coordType: point.coordType,
      time: point.time,
    })),
  )
}

export function formatTrackTime(time: string): string {
  return time.length > 11 ? time.slice(11) : time
}

export function formatTrackPoint(point: AMapPoint): string {
  return `${point.lng.toFixed(5)}, ${point.lat.toFixed(5)}`
}
