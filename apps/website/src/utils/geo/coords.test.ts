import { describe, expect, it } from 'vite-plus/test'
import { circleBounds } from './coords'

describe('circleBounds', () => {
  it('wraps a 300 m circle at Shenzhen latitude by the meter degree steps', () => {
    const [west, south, east, north] = circleBounds({ lng: 114.0668, lat: 22.648, radius: 300 })

    expect(north - 22.648).toBeCloseTo(0.002695, 6)
    expect(22.648 - south).toBeCloseTo(0.002695, 6)
    expect(east - 114.0668).toBeCloseTo(0.00292, 5)
    expect(114.0668 - west).toBeCloseTo(0.00292, 5)
  })

  it('returns the point for a zero radius circle', () => {
    expect(circleBounds({ lng: 114.0668, lat: 22.648, radius: 0 })).toEqual([
      114.0668, 22.648, 114.0668, 22.648,
    ])
  })

  it('clamps the longitude step near the poles', () => {
    const [west, , east] = circleBounds({ lng: 0, lat: 90, radius: 111_320 })

    expect(east - west).toBeCloseTo(2_000_000, 0)
  })
})
