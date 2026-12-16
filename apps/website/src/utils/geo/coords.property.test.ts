import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import { boundsOf, distanceMeters, wgs84ToGcj02 } from './coords'

const anyPoint = fc.record({
  lng: fc.double({ min: -180, max: 180, noNaN: true }),
  lat: fc.double({ min: -85, max: 85, noNaN: true }),
})

const mainlandPoint = fc.record({
  lng: fc.double({ min: 73, max: 135, noNaN: true }),
  lat: fc.double({ min: 18, max: 54, noNaN: true }),
})

describe('distanceMeters properties', () => {
  test('is a metric: non-negative, symmetric, and zero on one point', () => {
    fc.assert(
      fc.property(anyPoint, anyPoint, (a, b) => {
        const meters = distanceMeters(a, b)
        expect(meters).toBeGreaterThanOrEqual(0)
        expect(distanceMeters(a, a)).toBe(0)
        expect(distanceMeters(b, a)).toBeCloseTo(meters, 6)
      }),
    )
  })

  test('obeys the triangle inequality', () => {
    fc.assert(
      fc.property(anyPoint, anyPoint, anyPoint, (a, b, c) => {
        const viaB = distanceMeters(a, b) + distanceMeters(b, c)
        expect(distanceMeters(a, c)).toBeLessThanOrEqual(viaB + Math.max(1e-6, viaB * 1e-8))
      }),
    )
  })
})

describe('wgs84ToGcj02 properties', () => {
  test('moves every mainland point by the datum offset and no more', () => {
    fc.assert(
      fc.property(mainlandPoint, ({ lng, lat }) => {
        const shifted = wgs84ToGcj02(lng, lat)
        const meters = distanceMeters({ lng, lat }, shifted)

        expect(shifted).toEqual(wgs84ToGcj02(lng, lat))
        expect(meters).toBeGreaterThan(0)
        expect(meters).toBeLessThanOrEqual(700 + Math.max(1e-6, 700 * 1e-8))
      }),
    )
  })
})

describe('boundsOf properties', () => {
  test('returns the exact enclosing box for any non-empty point set', () => {
    fc.assert(
      fc.property(fc.array(anyPoint, { minLength: 1, maxLength: 12 }), (points) => {
        const [west, south, east, north] = boundsOf(points)

        expect(west).toBe(Math.min(...points.map((point) => point.lng)))
        expect(east).toBe(Math.max(...points.map((point) => point.lng)))
        expect(south).toBe(Math.min(...points.map((point) => point.lat)))
        expect(north).toBe(Math.max(...points.map((point) => point.lat)))
        for (const point of points) {
          expect(point.lng).toBeGreaterThanOrEqual(west)
          expect(point.lng).toBeLessThanOrEqual(east)
          expect(point.lat).toBeGreaterThanOrEqual(south)
          expect(point.lat).toBeLessThanOrEqual(north)
        }
      }),
    )
  })
})

describe('coordinate anchors', () => {
  test('shifts Shenzhen by the known offsets', () => {
    expect(wgs84ToGcj02(114.0668, 22.6305)).toEqual({
      lng: 114.07192836876777,
      lat: 22.627807751583635,
    })
  })

  test('keeps the meter unit at roughly 111 km per degree of latitude', () => {
    const degree = distanceMeters({ lng: 0, lat: 0 }, { lng: 0, lat: 1 })
    expect(degree).toBeGreaterThan(111_000)
    expect(degree).toBeLessThan(111_400)
  })
})
