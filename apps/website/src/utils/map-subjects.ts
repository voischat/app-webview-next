import type { AMapPoint } from '~/composables/useAMap'

/** Every coordinate type the point panel can show. */
export type MapSubjectKey = 'me' | 'device' | 'track' | 'sos' | 'fence'

/** A coordinate the point panel can show and focus. */
export interface MapSubject {
  key: MapSubjectKey
  /** Tab text; the page resolves it from i18n. */
  label: string
  /** GCJ-02 map position. */
  point: AMapPoint
  /**
   * The entry-supplied place name; it wins over reverse geocoding, which the
   * page skips while it is set.
   */
  addressName?: string
  /** Display time, e.g. `HH:mm:ss` or a full `YYYY-MM-DD HH:mm:ss`. */
  time?: string
  rawLng?: number
  rawLat?: number
  /** Accuracy radius in meters; a fence keeps it unset and carries `radius`. */
  accuracy?: number | null
  coordType?: 0 | 1
  /** Fence radius in meters. */
  radius?: number
  /** Where this point sits inside a multi-point type, e.g. SOS 2/5. */
  step?: { index: number; count: number }
}

/**
 * How close the phone's own fix must be to the nearest other coordinate for the
 * entry camera to include it. Farther out the tab still jumps to it, but a
 * cross-country fix must not shrink everyone else to a dot.
 */
export const NEAR_ME_RADIUS_METERS = 20_000

/** The subset of vue-i18n's `t` this formatter needs. */
type Translate = (key: string, named?: Record<string, string | number>) => string

/** The panel's definition list: raw coordinates, accuracy (or fence radius), datum. */
export function subjectRows(subject: MapSubject, t: Translate): { label: string; value: string }[] {
  // The wire pair keeps its own datum; the map position is always GCJ-02.
  const lng = subject.rawLng ?? subject.point.lng
  const lat = subject.rawLat ?? subject.point.lat
  const rows = [{ label: t('device.coordinates'), value: `${lng.toFixed(6)}, ${lat.toFixed(6)}` }]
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
