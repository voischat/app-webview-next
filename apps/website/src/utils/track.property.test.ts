import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import { wgs84ToGcj02 } from './coords'
import type { TrackPoint } from './device-api'
import { buildDayTrack } from './track'

const trackPoint = fc.record({
  lng: fc.double({ min: -180, max: 180, noNaN: true }),
  lat: fc.double({ min: -85, max: 85, noNaN: true }),
  time: fc
    .integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2030, 0, 1) })
    .map((millis) => new Date(millis).toISOString().slice(0, 19).replace('T', ' ')),
  radius: fc.nat({ max: 1000 }),
  coordType: fc.constantFrom<0 | 1>(0, 1),
})

interface BuiltPoint {
  lng: number
  lat: number
  rawLng: number
  rawLat: number
  radius: number
  coordType: 0 | 1
  time: string
}

function expectedPoint(point: TrackPoint): BuiltPoint {
  const position =
    point.coordType === 1 ? wgs84ToGcj02(point.lng, point.lat) : { lng: point.lng, lat: point.lat }

  return {
    lng: position.lng,
    lat: position.lat,
    rawLng: point.lng,
    rawLat: point.lat,
    radius: point.radius,
    coordType: point.coordType,
    time: point.time,
  }
}

function samePoint(left: BuiltPoint, right: BuiltPoint): boolean {
  return (
    left.lng === right.lng &&
    left.lat === right.lat &&
    left.rawLng === right.rawLng &&
    left.rawLat === right.rawLat &&
    left.radius === right.radius &&
    left.coordType === right.coordType &&
    left.time === right.time
  )
}

function isSubsequence(output: BuiltPoint[], input: TrackPoint[]): boolean {
  let index = 0
  for (const point of output) {
    while (index < input.length && !samePoint(point, expectedPoint(input[index]!))) index += 1
    if (index >= input.length) return false
    index += 1
  }
  return true
}

describe('buildDayTrack properties', () => {
  test('keeps an ordered subsequence of the converted wire points', () => {
    fc.assert(
      fc.property(fc.array(trackPoint, { maxLength: 10 }), (points) => {
        const output = buildDayTrack(points)

        expect(output.length).toBeLessThanOrEqual(points.length)
        expect(isSubsequence(output, points)).toBe(true)
      }),
    )
  })

  test('never drops the first or the last point', () => {
    fc.assert(
      fc.property(fc.array(trackPoint, { minLength: 1, maxLength: 10 }), (points) => {
        const output = buildDayTrack(points)

        expect(samePoint(output[0]!, expectedPoint(points[0]!))).toBe(true)
        expect(samePoint(output.at(-1)!, expectedPoint(points.at(-1)!))).toBe(true)
      }),
    )
  })

  test('leaves a run of fewer than three points untouched', () => {
    fc.assert(
      fc.property(fc.array(trackPoint, { maxLength: 2 }), (points) => {
        expect(buildDayTrack(points)).toEqual(points.map(expectedPoint))
      }),
    )
  })

  test('shifts a WGS-84 wire point and keeps a GCJ-02 one in place', () => {
    fc.assert(
      fc.property(trackPoint, (point) => {
        const [built] = buildDayTrack([point])

        expect(built).toEqual(expectedPoint(point))
        if (point.coordType === 1) {
          expect(built?.lng).toBe(wgs84ToGcj02(point.lng, point.lat).lng)
        } else {
          expect(built?.lng).toBe(point.lng)
          expect(built?.lat).toBe(point.lat)
        }
      }),
    )
  })
})
