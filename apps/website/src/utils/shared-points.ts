import type { LocationQuery, LocationQueryValue } from 'vue-router'
import type { AMapPoint } from '~/composables/useAMap'
import { wgs84ToGcj02 } from '~/utils/coords'
import type { TrackMapPoint } from '~/utils/track'

/** The most points one entry draws; parsing drops the rest. */
export const MAX_SHARED_POINTS = 20

/**
 * One App point and the entry's place name for it. Only the main point carries
 * the name; later points hold an empty string and let the page reverse-geocode.
 */
export interface SharedPoint extends TrackMapPoint {
  addressName: string
}

/** The first value of a query key; vue-router repeats a key as an array. */
function firstQueryValue(
  value: LocationQueryValue | LocationQueryValue[] | undefined,
): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

interface RawPair {
  rawLng: number
  rawLat: number
}

/** One `lng,lat` pair in wire coordinates; null when malformed or out of range. */
function parsePair(text: string): RawPair | null {
  const parts = text.split(',')
  if (parts.length !== 2) return null
  const lngText = parts[0]?.trim() ?? ''
  const latText = parts[1]?.trim() ?? ''
  // `Number('')` is 0, so a blank part must fail before the numeric check.
  if (lngText === '' || latText === '') return null
  const rawLng = Number(lngText)
  const rawLat = Number(latText)
  if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) return null
  if (rawLng < -180 || rawLng > 180 || rawLat < -90 || rawLat > 90) return null
  return { rawLng, rawLat }
}

/** Unix milliseconds as local `YYYY-MM-DD HH:mm:ss`; '' for a missing or invalid value. */
function formatSharedTime(value: string | null): string {
  // TODO: the App's `time` unit is still unconfirmed (2026-12-09); keep the
  // documented Unix-millisecond contract until the client team answers.
  // A missing value reads as 0, so the positive check covers it too.
  const millis = Number(value)
  if (!Number.isInteger(millis) || millis <= 0) return ''
  const date = new Date(millis)
  if (Number.isNaN(date.getTime())) return ''
  const year = `${date.getFullYear()}`
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  const hours = `${date.getHours()}`.padStart(2, '0')
  const minutes = `${date.getMinutes()}`.padStart(2, '0')
  const seconds = `${date.getSeconds()}`.padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

/**
 * Parse the App's `markers`, `time`, `coord`, and `address-name` query into map
 * points. Invalid pairs drop on their own; duplicates collapse, and the list
 * truncates to `MAX_SHARED_POINTS`. `coord=wgs84` converts the map position to
 * GCJ-02 while `rawLng`/`rawLat` keep the wire pair. Only the first point
 * carries the time and the place name; the others get empty strings, which
 * hides the panel's time row and falls back to reverse geocoding.
 */
export function parseSharedPoints(query: LocationQuery): SharedPoint[] {
  const markers = firstQueryValue(query.markers)
  if (markers === null) return []
  const isWgs84 = firstQueryValue(query.coord) === 'wgs84'
  const time = formatSharedTime(firstQueryValue(query.time))
  const addressName = (firstQueryValue(query['address-name']) ?? '').trim()
  const seen = new Set<string>()
  const points: SharedPoint[] = []
  for (const text of markers.split(';')) {
    if (points.length >= MAX_SHARED_POINTS) break
    const pair = parsePair(text)
    if (!pair) continue
    const key = `${pair.rawLng},${pair.rawLat}`
    if (seen.has(key)) continue
    seen.add(key)
    const position = isWgs84
      ? wgs84ToGcj02(pair.rawLng, pair.rawLat)
      : { lng: pair.rawLng, lat: pair.rawLat }
    points.push({
      lng: position.lng,
      lat: position.lat,
      rawLng: pair.rawLng,
      rawLat: pair.rawLat,
      radius: 0,
      coordType: isWgs84 ? 1 : 0,
      time: points.length === 0 ? time : '',
      addressName: points.length === 0 ? addressName : '',
    })
  }
  return points
}

/**
 * AMap's URI route-planning page. `from` is optional because the page asks the
 * browser for its own location when the phone has no fix; `callnative=0` keeps
 * the native container from trying to launch the AMap app in place.
 */
export function buildAmapNavigationUrl(to: AMapPoint, from?: AMapPoint | null): string {
  const parts = [`to=${to.lng.toFixed(6)},${to.lat.toFixed(6)}`]
  if (from) parts.push(`from=${from.lng.toFixed(6)},${from.lat.toFixed(6)}`)
  parts.push('mode=car', 'policy=0', 'src=vois-webview', 'callnative=0')
  return `https://uri.amap.com/navigation?${parts.join('&')}`
}
