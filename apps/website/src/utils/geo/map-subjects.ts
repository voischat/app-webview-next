import type { AMapPoint } from '~/composables/useAMap'

type MapSubjectKey = 'me' | 'device' | 'track' | 'sos' | 'fence'

export interface MapSubject {
  key: MapSubjectKey
  label: string
  point: AMapPoint
  name?: string
  addressName?: string
  time?: string
  rawLng?: number
  rawLat?: number
  accuracy?: number | null
  coordType?: 0 | 1
  radius?: number
  step?: { index: number; count: number }
}

export const NEAR_ME_RADIUS_METERS = 20_000

type Translate = (key: string, named?: Record<string, string | number>) => string

export function subjectRows(subject: MapSubject, t: Translate): { label: string; value: string }[] {
  const lng = subject.rawLng ?? subject.point.lng
  const lat = subject.rawLat ?? subject.point.lat
  const rows: { label: string; value: string }[] = []
  const name = subject.key === 'fence' ? (subject.name?.trim() ?? '') : ''
  if (name) rows.push({ label: t('device.fenceName'), value: name })
  rows.push({ label: t('device.coordinates'), value: `${lng.toFixed(6)}, ${lat.toFixed(6)}` })
  if (subject.key === 'fence' && subject.radius != null) {
    rows.push({
      label: t('device.fenceRadius'),
      value: t('device.fenceRadiusValue', { n: Math.round(subject.radius) }),
    })
  } else {
    const accuracy = subject.accuracy
    rows.push({
      label: t('device.accuracy'),
      value:
        accuracy != null && accuracy > 0
          ? t('device.accuracyValue', { meters: Math.round(accuracy) })
          : t('device.accuracyUnknown'),
    })
  }
  rows.push({
    label: t('device.coordinateSystem'),
    value: subject.coordType === 1 ? 'WGS-84' : 'GCJ-02',
  })
  return rows
}
