import type { LocationQuery, LocationQueryValue } from 'vue-router'
import type { AMapPoint } from '~/composables/useAMap'
import { wgs84ToGcj02 } from '~/utils/geo/coords'
import type { TrackMapPoint } from '~/utils/geo/track'

export const MAX_SHARED_POINTS = 20
export const MAX_SHARED_ADDRESS_LENGTH = 80

export interface SharedPoint extends TrackMapPoint {
  addressName: string
}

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

function parsePair(text: string): RawPair | null {
  const parts = text.split(',')
  if (parts.length !== 2) return null
  const lngText = parts[0]?.trim() ?? ''
  const latText = parts[1]?.trim() ?? ''
  if (lngText === '' || latText === '') return null
  const rawLng = Number(lngText)
  const rawLat = Number(latText)
  if (!Number.isFinite(rawLng) || !Number.isFinite(rawLat)) return null
  if (rawLng < -180 || rawLng > 180 || rawLat < -90 || rawLat > 90) return null
  return { rawLng, rawLat }
}

function formatSharedTime(value: string | null): string {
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

export function parseSharedPoints(query: LocationQuery): SharedPoint[] {
  const markers = firstQueryValue(query.markers)
  if (markers === null) return []
  const isWgs84 = firstQueryValue(query.coord) === 'wgs84'
  const time = formatSharedTime(firstQueryValue(query.time))
  const addressName = (firstQueryValue(query['address-name']) ?? '')
    .trim()
    .slice(0, MAX_SHARED_ADDRESS_LENGTH)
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

export function buildAmapNavigationUrl(to: AMapPoint, from?: AMapPoint | null): string {
  const parts = [`to=${to.lng.toFixed(6)},${to.lat.toFixed(6)}`]
  if (from) parts.push(`from=${from.lng.toFixed(6)},${from.lat.toFixed(6)}`)
  parts.push('mode=car', 'policy=0', 'src=vois-webview', 'callnative=0')
  return `https://uri.amap.com/navigation?${parts.join('&')}`
}
