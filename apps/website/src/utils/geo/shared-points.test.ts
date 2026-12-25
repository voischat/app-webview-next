import { describe, expect, it } from 'vite-plus/test'
import { wgs84ToGcj02 } from '~/utils/geo/coords'
import {
  buildAmapNavigationUrl,
  MAX_SHARED_ADDRESS_LENGTH,
  MAX_SHARED_POINTS,
  parseSharedPoints,
} from './shared-points'

const TIME_MILLIS = new Date(2026, 10, 16, 8, 35, 12).getTime()
const TIME_TEXT = '2026-11-16 08:35:12'

function point(lng: number, lat: number) {
  return {
    lng,
    lat,
    rawLng: lng,
    rawLat: lat,
    radius: 0,
    coordType: 0,
    time: '',
    addressName: '',
  }
}

describe('parseSharedPoints', () => {
  it('returns no points without a markers value', () => {
    expect(parseSharedPoints({})).toEqual([])
    expect(parseSharedPoints({ markers: '' })).toEqual([])
    expect(parseSharedPoints({ markers: null })).toEqual([])
  })

  it('parses one pair into a map point', () => {
    expect(parseSharedPoints({ markers: '114.0668,22.6305' })).toEqual([point(114.0668, 22.6305)])
  })

  it('parses several pairs in order', () => {
    expect(parseSharedPoints({ markers: '114.0668,22.6305;114.07,22.635' })).toEqual([
      point(114.0668, 22.6305),
      point(114.07, 22.635),
    ])
  })

  it('drops a pair with a missing latitude', () => {
    expect(parseSharedPoints({ markers: '114.0668;114.07,22.635' })).toEqual([
      point(114.07, 22.635),
    ])
    expect(parseSharedPoints({ markers: '114.0668,' })).toEqual([])
  })

  it('drops non-numeric parts', () => {
    expect(parseSharedPoints({ markers: 'abc,22.6305;114.07,def' })).toEqual([])
    expect(parseSharedPoints({ markers: '114.0668,22.6305,30' })).toEqual([])
  })

  it('drops coordinates outside the longitude and latitude ranges', () => {
    expect(parseSharedPoints({ markers: '181,22.6305;-181,22.6305' })).toEqual([])
    expect(parseSharedPoints({ markers: '114.0668,91;114.0668,-91' })).toEqual([])
    expect(parseSharedPoints({ markers: '-180,-90;180,90' })).toHaveLength(2)
  })

  it('drops duplicates and keeps the first occurrence', () => {
    expect(
      parseSharedPoints({ markers: '114.0668,22.6305;114.0668,22.6305;114.07,22.635' }),
    ).toEqual([point(114.0668, 22.6305), point(114.07, 22.635)])
  })

  it('truncates to the shared-point cap', () => {
    const markers = Array.from({ length: MAX_SHARED_POINTS + 5 }, (_, i) => `${i},${i}`).join(';')
    const parsed = parseSharedPoints({ markers })
    expect(MAX_SHARED_POINTS).toBe(20)
    expect(parsed).toHaveLength(MAX_SHARED_POINTS)
    expect(parsed.at(-1)?.lng).toBe(MAX_SHARED_POINTS - 1)
  })

  it('takes the first value of a repeated markers key', () => {
    expect(parseSharedPoints({ markers: ['114.0668,22.6305', '1,1'] })).toEqual([
      point(114.0668, 22.6305),
    ])
  })

  it('converts a wgs84 pair and keeps the wire coordinate', () => {
    const [parsed] = parseSharedPoints({ markers: '114.0668,22.6305', coord: 'wgs84' })
    const converted = wgs84ToGcj02(114.0668, 22.6305)
    expect(parsed?.lng).toBeCloseTo(converted.lng, 10)
    expect(parsed?.lat).toBeCloseTo(converted.lat, 10)
    expect(parsed?.rawLng).toBe(114.0668)
    expect(parsed?.rawLat).toBe(22.6305)
    expect(parsed?.coordType).toBe(1)
  })

  it('keeps anything else as gcj02', () => {
    const [parsed] = parseSharedPoints({ markers: '114.0668,22.6305', coord: 'gcj02' })
    expect(parsed?.coordType).toBe(0)
    expect(parsed?.lng).toBe(114.0668)
    expect(parsed?.lat).toBe(22.6305)
  })

  it('puts the time on the first point only', () => {
    const parsed = parseSharedPoints({
      markers: '114.0668,22.6305;114.07,22.635',
      time: `${TIME_MILLIS}`,
    })
    expect(parsed[0]?.time).toBe(TIME_TEXT)
    expect(parsed[1]?.time).toBe('')
  })

  it('ignores a missing or invalid time', () => {
    const cases = ['', '-1', '0', 'abc', '1.5', '1e20']
    for (const time of cases) {
      const [parsed] = parseSharedPoints({ markers: '114.0668,22.6305', time })
      expect(parsed?.time, time).toBe('')
    }
  })

  it('puts the address name on the first point only', () => {
    const parsed = parseSharedPoints({
      markers: '114.0668,22.6305;114.07,22.635',
      'address-name': 'Shenzhen Bay Park',
    })
    expect(parsed[0]?.addressName).toBe('Shenzhen Bay Park')
    expect(parsed[1]?.addressName).toBe('')
  })

  it('trims the address name and drops a blank one', () => {
    const [trimmed] = parseSharedPoints({
      markers: '114.0668,22.6305',
      'address-name': '  Home  ',
    })
    expect(trimmed?.addressName).toBe('Home')
    for (const addressName of ['', '   ']) {
      const [blank] = parseSharedPoints({
        markers: '114.0668,22.6305',
        'address-name': addressName,
      })
      expect(blank?.addressName, addressName).toBe('')
    }
  })

  it('caps a long address name after trimming it', () => {
    const longName = `  ${'A'.repeat(MAX_SHARED_ADDRESS_LENGTH)}${'B'.repeat(40)}  `
    const [parsed] = parseSharedPoints({
      markers: '114.0668,22.6305',
      'address-name': longName,
    })
    expect(MAX_SHARED_ADDRESS_LENGTH).toBe(80)
    expect(parsed?.addressName).toBe('A'.repeat(MAX_SHARED_ADDRESS_LENGTH))
  })

  it('takes the first value of a repeated address-name key', () => {
    const [parsed] = parseSharedPoints({
      markers: '114.0668,22.6305',
      'address-name': ['First', 'Second'],
    })
    expect(parsed?.addressName).toBe('First')
  })

  it('ignores an address name without any valid point', () => {
    expect(parseSharedPoints({ markers: 'abc', 'address-name': 'Home' })).toEqual([])
  })
})

describe('buildAmapNavigationUrl', () => {
  it('builds the route URL with the destination alone', () => {
    expect(buildAmapNavigationUrl({ lng: 114.0668, lat: 22.6305 })).toBe(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('adds the start point when one is given', () => {
    expect(buildAmapNavigationUrl({ lng: 114.0668, lat: 22.6305 }, { lng: 113.9, lat: 22.5 })).toBe(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&from=113.900000,22.500000&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })

  it('omits a null start point', () => {
    expect(buildAmapNavigationUrl({ lng: 114.0668, lat: 22.6305 }, null)).toBe(
      'https://uri.amap.com/navigation?to=114.066800,22.630500&mode=car&policy=0&src=vois-webview&callnative=0',
    )
  })
})
