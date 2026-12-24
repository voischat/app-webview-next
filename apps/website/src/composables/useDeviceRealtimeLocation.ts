import { useQuery } from '@pinia/colada'
import { useDocumentVisibility, useIntervalFn } from '@vueuse/core'
import { shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { getDeviceRealtimeLocation, getRecentTrackPoint, type TrackPoint } from '~/api/device'

export const DEVICE_LOCATION_POLL_MS = 10_000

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

  const fallbackFix = shallowRef<TrackPoint | null>(null)
  let fallbackDeviceId: number | null = null

  const lastFix = shallowRef<TrackPoint | null>(state.value.data ?? null)
  let knownDeviceId = toValue(deviceId)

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
        .catch(() => {})
    },
    { immediate: true },
  )

  async function refresh(): Promise<TrackPoint | null> {
    const id = toValue(deviceId)
    const result = await refetch()
    if (toValue(deviceId) !== id) return null
    if (result.data) lastFix.value = result.data
    if (result.status === 'error' && id != null) {
      try {
        const point = await getRecentTrackPoint(id)
        if (toValue(deviceId) === id) {
          fallbackFix.value = point
          if (point) lastFix.value = point
        }
      } catch {}
    }
    return lastFix.value
  }

  if (options.poll !== false) {
    const visibility = useDocumentVisibility()
    const { pause, resume } = useIntervalFn(() => void refetch(), DEVICE_LOCATION_POLL_MS, {
      immediate: false,
    })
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
