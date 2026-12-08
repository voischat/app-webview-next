import type { AMapPoint } from '~/composables/useAMap'
import { distanceMeters, wgs84ToGcj02 } from '~/utils/coords'
import type { TrackPoint } from '~/utils/device-api'

/** One day point ready for AMap: the wire fields plus the GCJ-02 map position. */
export interface TrackMapPoint extends AMapPoint {
  /** Wire coordinate before the GCJ-02 conversion. */
  rawLng: number
  rawLat: number
  /** Accuracy radius in meters; 0 when the device reported none. */
  radius: number
  /** 0 = GCJ-02, 1 = WGS-84. */
  coordType: 0 | 1
  /** `YYYY-MM-DD HH:mm:ss`, device-local, display only. */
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

/**
 * Drop isolated GPS spikes the way native does: a dot flies away and comes
 * straight back. A point is a spike when both hops exceed 100 m/s while its
 * neighbours are close to each other; real movement keeps the point.
 */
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

/** Convert first: a day may mix WGS-84 and GCJ-02 points, so the spike filter
 * must compare coordinates in one system. */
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

/** `2026-11-16 08:35:12` -> `08:35:12`; returns the input when shorter. */
export function formatTrackTime(time: string): string {
  return time.length > 11 ? time.slice(11) : time
}

export function formatTrackPoint(point: AMapPoint): string {
  return `${point.lng.toFixed(5)}, ${point.lat.toFixed(5)}`
}
