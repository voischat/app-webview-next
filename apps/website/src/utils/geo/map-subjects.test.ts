import { describe, expect, it } from 'vite-plus/test'
import { subjectRows, type MapSubject } from './map-subjects'

function t(key: string, named?: Record<string, string | number>): string {
  switch (key) {
    case 'device.coordinates':
      return 'Coordinates'
    case 'device.accuracy':
      return 'Accuracy'
    case 'device.accuracyValue':
      return `±${named?.meters} m`
    case 'device.accuracyUnknown':
      return 'Not reported'
    case 'device.fenceName':
      return 'Fence name'
    case 'device.fenceRadius':
      return 'Fence radius'
    case 'device.fenceRadiusValue':
      return `${named?.n} m`
    case 'device.coordinateSystem':
      return 'Coordinate system'
    default:
      return key
  }
}

function subject(overrides: Partial<MapSubject>): MapSubject {
  return {
    key: 'device',
    label: 'Device location',
    point: { lng: 114.071928, lat: 22.627807 },
    rawLng: 114.0668,
    rawLat: 22.6305,
    accuracy: 12.4,
    coordType: 0,
    ...overrides,
  }
}

describe('subjectRows', () => {
  it('renders the raw wire pair, the rounded accuracy, and the datum', () => {
    expect(subjectRows(subject({}), t)).toEqual([
      { label: 'Coordinates', value: '114.066800, 22.630500' },
      { label: 'Accuracy', value: '±12 m' },
      { label: 'Coordinate system', value: 'GCJ-02' },
    ])
  })

  it('reports a missing accuracy instead of a zero radius', () => {
    const rows = subjectRows(subject({ accuracy: 0 }), t)
    expect(rows[1]).toEqual({ label: 'Accuracy', value: 'Not reported' })
  })

  it('shows the fence radius in place of the accuracy', () => {
    const rows = subjectRows(subject({ key: 'fence', accuracy: undefined, radius: 300 }), t)
    expect(rows[1]).toEqual({ label: 'Fence radius', value: '300 m' })
  })

  it('leads the fence rows with the trimmed fence name', () => {
    const rows = subjectRows(
      subject({ key: 'fence', accuracy: undefined, radius: 300, name: '  Home  ' }),
      t,
    )
    expect(rows).toEqual([
      { label: 'Fence name', value: 'Home' },
      { label: 'Coordinates', value: '114.066800, 22.630500' },
      { label: 'Fence radius', value: '300 m' },
      { label: 'Coordinate system', value: 'GCJ-02' },
    ])
  })

  it('omits a blank fence name and ignores names on other subjects', () => {
    const blank = subjectRows(
      subject({ key: 'fence', accuracy: undefined, radius: 300, name: '   ' }),
      t,
    )
    expect(blank[0]).toEqual({ label: 'Coordinates', value: '114.066800, 22.630500' })
    const device = subjectRows(subject({ name: 'Home' }), t)
    expect(device[0]).toEqual({ label: 'Coordinates', value: '114.066800, 22.630500' })
  })

  it('labels a WGS-84 wire pair', () => {
    expect(subjectRows(subject({ coordType: 1 }), t)[2]?.value).toBe('WGS-84')
  })

  it('falls back to the map position when the wire pair is absent', () => {
    const rows = subjectRows(subject({ rawLng: undefined, rawLat: undefined }), t)
    expect(rows[0]?.value).toBe('114.071928, 22.627807')
  })
})
