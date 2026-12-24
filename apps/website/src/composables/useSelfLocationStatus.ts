import { computed, type ComputedRef } from 'vue'
import type { UseRealtimeLocation } from '~/composables/useRealtimeLocation'

type Translate = (key: string) => string

export interface SelfLocationStatus {
  titleText: ComputedRef<string>
  canRetry: ComputedRef<boolean>
  restart: () => void
}

export function useSelfLocationStatus(
  realtime: UseRealtimeLocation,
  t: Translate,
): SelfLocationStatus {
  const timeText = computed(() => {
    const fix = realtime.point.value
    if (!fix) return ''
    const date = new Date(fix.time)
    const hh = `${date.getHours()}`.padStart(2, '0')
    const mm = `${date.getMinutes()}`.padStart(2, '0')
    const ss = `${date.getSeconds()}`.padStart(2, '0')
    return `${hh}:${mm}:${ss}`
  })

  const titleText = computed(() => {
    switch (realtime.status.value) {
      case 'denied':
        return t('device.realtimeDenied')
      case 'error':
        return t('device.myLocationError')
      case 'starting':
        return realtime.permission.value === 'denied'
          ? t('device.realtimePendingPermission')
          : t('device.myLocationWaiting')
      case 'tracking':
        return timeText.value
          ? `${t('device.myLocationTracking')} ${timeText.value}`
          : t('device.myLocationWaiting')
      default:
        return t('device.myLocationIdle')
    }
  })

  const canRetry = computed(() => {
    const status = realtime.status.value
    if (status === 'starting') return false
    if (status === 'denied' || status === 'error') return true
    return realtime.point.value == null
  })

  function restart(): void {
    realtime.stop()
    realtime.start()
  }

  return { titleText, canRetry, restart }
}
