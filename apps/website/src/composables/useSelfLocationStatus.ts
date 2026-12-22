import { computed, type ComputedRef } from 'vue'
import type { UseRealtimeLocation } from '~/composables/useRealtimeLocation'

type Translate = (key: string) => string

export interface SelfLocationStatus {
  statusText: ComputedRef<string>
  timeText: ComputedRef<string>
  titleText: ComputedRef<string>
  canRetry: ComputedRef<boolean>
}

export function useSelfLocationStatus(
  realtime: UseRealtimeLocation,
  t: Translate,
): SelfLocationStatus {
  const statusText = computed(() => {
    switch (realtime.status.value) {
      case 'tracking':
        return t('device.myLocationTracking')
      case 'starting':
        return realtime.permission.value === 'denied'
          ? t('device.realtimePendingPermission')
          : t('device.myLocationWaiting')
      case 'denied':
        return t('device.realtimeDenied')
      case 'error':
        return t('device.myLocationError')
      default:
        return t('device.myLocationIdle')
    }
  })

  const timeText = computed(() => {
    const fix = realtime.point.value
    if (!fix) return ''
    const date = new Date(fix.time)
    const hh = `${date.getHours()}`.padStart(2, '0')
    const mm = `${date.getMinutes()}`.padStart(2, '0')
    const ss = `${date.getSeconds()}`.padStart(2, '0')
    return `${hh}:${mm}:${ss}`
  })

  const titleText = computed(() =>
    realtime.status.value === 'tracking' && timeText.value
      ? `${statusText.value} ${timeText.value}`
      : statusText.value,
  )

  const canRetry = computed(
    () => realtime.status.value === 'error' || realtime.status.value === 'denied',
  )

  return { statusText, timeText, titleText, canRetry }
}
