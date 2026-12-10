// @env browser

import { useQuery } from '@pinia/colada'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { getDeviceRealtimeLocation, getRecentTrackPoint, type TrackPoint } from '~/utils/device-api'

/**
 * The server reports its cached socket frame, so a poll faster than the device
 * uploads gains nothing. 10 s is the shortest cadence worth a request.
 */
export const DEVICE_LOCATION_POLL_MS = 10_000

/**
 * Polls the device's realtime location while its page is mounted. The last
 * good fix outlives a null answer, so a device that stops reporting keeps its
 * dot on the map instead of blinking away.
 *
 * The realtime route is primary. While it is missing or failing, the day's last
 * track point stands in, which is the behavior before this endpoint existed; it
 * is fetched once per visit, not once per poll.
 */
export function useDeviceRealtimeLocation(
  deviceId: MaybeRefOrGetter<number | null>,
  options: { poll?: boolean } = {},
) {
  const { state, refetch } = useQuery({
    key: () => ['device-management', 'device', 'realtime-location', toValue(deviceId)],
    enabled: () => toValue(deviceId) != null,
    query: () => {
      const id = toValue(deviceId)
      return id == null ? Promise.resolve(null) : getDeviceRealtimeLocation(id)
    },
  })

  /** The pre-migration source, only while the realtime route fails. */
  const fallbackFix = shallowRef<TrackPoint | null>(null)
  let fallbackDeviceId: number | null = null

  /** The cached entry is shared across pages, so a revisit starts with its fix. */
  const lastFix = shallowRef<TrackPoint | null>(state.value.data ?? null)
  let knownDeviceId = toValue(deviceId)

  // A new device owns none of the old device's fixes; a null answer for the
  // same device keeps the previous one.
  watch(
    () => [toValue(deviceId), state.value.status, state.value.data, fallbackFix.value] as const,
    ([id, status, realtimeFix, trackFix]) => {
      if (id !== knownDeviceId) {
        knownDeviceId = id
        fallbackDeviceId = null
        fallbackFix.value = null
        lastFix.value = realtimeFix ?? null
        return
      }
      const fix = realtimeFix ?? (status === 'error' ? trackFix : null)
      if (fix) lastFix.value = fix
      if (status !== 'error' || id == null || fallbackDeviceId === id) return
      fallbackDeviceId = id
      void getRecentTrackPoint(id)
        .then((point) => {
          if (toValue(deviceId) === id) fallbackFix.value = point
        })
        .catch(() => {
          // The realtime failure is the state the pages see; a missing fallback
          // only leaves the device fix absent.
        })
    },
    { immediate: true },
  )

  /** A manual refresh covers the fallback too; it returns the fix the pages can show. */
  async function refresh(): Promise<TrackPoint | null> {
    const result = await refetch()
    if (result.data) lastFix.value = result.data
    const id = toValue(deviceId)
    if (result.status === 'error' && id != null) {
      try {
        const point = await getRecentTrackPoint(id)
        if (toValue(deviceId) === id) {
          fallbackFix.value = point
          if (point) lastFix.value = point
        }
      } catch {
        // Keep the realtime failure as the reported state.
      }
    }
    return lastFix.value
  }

  if (options.poll !== false) {
    const visibility = useDocumentVisibility()
    const { pause, resume } = useIntervalFn(() => void refetch(), DEVICE_LOCATION_POLL_MS, {
      immediate: false,
    })
    // Hidden pages skip the poll; the first visible frame refetches at once,
    // then the timer carries on. A duplicate refetch from Colada's own focus
    // handling is harmless.
    watch(
      visibility,
      (next, previous) => {
        if (next === 'hidden') {
          pause()
          return
        }
        resume()
        if (previous === 'hidden') void refetch()
      },
      { immediate: true },
    )
  }

  return { state, refetch, refresh, lastFix }
}
