// @env browser

import { useQuery } from '@pinia/colada'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { getDeviceRealtimeLocation, type TrackPoint } from '~/utils/device-api'

/**
 * The device's freshest reporting mode is the upper bound; polling faster only
 * rereads the server's cached frame.
 */
export const DEVICE_LOCATION_POLL_MS = 10_000

/**
 * Polls the device's realtime location while its page is mounted. The last
 * good fix outlives a null answer, so a device that stops reporting keeps its
 * dot on the map instead of blinking away.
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

  /** The cached entry is shared across pages, so a revisit starts with its fix. */
  const lastFix = shallowRef<TrackPoint | null>(state.value.data ?? null)
  let knownDeviceId = toValue(deviceId)

  // A new device owns none of the old device's fixes; a null answer for the
  // same device keeps the previous one.
  watch(
    () => [toValue(deviceId), state.value.data] as const,
    ([id, data]) => {
      if (id !== knownDeviceId) {
        knownDeviceId = id
        lastFix.value = data ?? null
        return
      }
      if (data) lastFix.value = data
    },
    { immediate: true },
  )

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

  return { state, refetch, lastFix }
}
