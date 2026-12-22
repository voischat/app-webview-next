// @vitest-environment jsdom
import { EffectScope } from 'vue'
import { describe, expect, it, vi } from 'vite-plus/test'
import { useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { LOCATION_ERR_PERMISSION_DENIED, type StartLocationRes } from '~/bridge/location-bridge'

const T = {
  'device.myLocationTracking': '我的实时位置',
  'device.myLocationWaiting': '正在获取我的位置…',
  'device.myLocationIdle': '我的位置未开始',
  'device.realtimePendingPermission': '定位权限未开启，请在弹窗中允许，或前往系统设置开启',
  'device.realtimeDenied': '定位权限未开启，请在系统设置中开启定位权限后，点此重试。',
  'device.myLocationError': '定位未启动，可能是定位权限弹窗未处理，点击重试',
} satisfies Record<string, string>
// SAFETY: the translate signature is total over the device.* keys this test passes.
const t = (key: string): string => T[key as keyof typeof T] ?? key

const FIX_TIME = new Date(2026, 11, 22, 11, 2, 3).getTime()

function makeSource(status: 'ok' | 'denied') {
  return {
    async permissions() {
      return { granted: status === 'ok' }
    },
    async start(): Promise<StartLocationRes> {
      if (status === 'denied') return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' }
      return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
    },
    async get() {
      return {
        errcode: 0,
        errmsg: 'ok',
        data: {
          coordType: 'gcj02' as const,
          location: {
            latitude: 22.63,
            longitude: 114.06,
            altitude: null,
            accuracy: 20,
            speed: null,
            bearing: null,
            time: FIX_TIME,
            name: null,
            address: null,
          },
        },
      }
    },
  }
}

function setup(status: 'ok' | 'denied') {
  const scope = new EffectScope()
  const inside = scope.run(() => {
    const realtime = useRealtimeLocation({ source: makeSource(status), immediate: true })
    return { realtime, self: useSelfLocationStatus(realtime, t) }
  })
  if (!inside) throw new Error('effect scope returned nothing')
  return inside
}

describe('useSelfLocationStatus', () => {
  it('reads the tracking fix as the status line with the fix time', async () => {
    const { realtime, self } = setup('ok')
    await vi.waitFor(() => expect(realtime.status.value).toBe('tracking'))
    expect(self.statusText.value).toBe('我的实时位置')
    expect(self.titleText.value).toBe('我的实时位置 11:02:03')
    expect(self.canRetry.value).toBe(false)
  })

  it('marks the denied state retryable with the denial text', async () => {
    const { realtime, self } = setup('denied')
    await vi.waitFor(() => expect(realtime.status.value).toBe('denied'))
    expect(self.statusText.value).toBe('定位权限未开启，请在系统设置中开启定位权限后，点此重试。')
    expect(self.titleText.value).toBe('定位权限未开启，请在系统设置中开启定位权限后，点此重试。')
    expect(self.canRetry.value).toBe(true)
  })
})
