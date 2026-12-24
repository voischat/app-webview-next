// @vitest-environment jsdom
import { EffectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  LOCATION_MIN_INTERVAL_MS,
  LOCATION_ERR_PERMISSION_DENIED,
  type StartLocationRes,
} from '~/bridge/location-bridge'
import { useRealtimeLocation, type RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'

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

function makeSource(
  status: 'ok' | 'denied' | 'no-fix',
  counts?: { starts: number[]; stops: number[] },
): RealtimeLocationSource {
  return {
    async permissions() {
      return { granted: status !== 'denied' }
    },
    async start(): Promise<StartLocationRes> {
      counts?.starts.push(0)
      if (status === 'denied') return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' }
      return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
    },
    stop() {
      counts?.stops.push(0)
    },
    async get() {
      if (status === 'no-fix') {
        return { errcode: 0, errmsg: 'ok', data: { coordType: 'gcj02', location: null } }
      }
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

function setup(status: 'ok' | 'denied' | 'no-fix') {
  const scope = new EffectScope()
  const inside = scope.run(() => {
    const realtime = useRealtimeLocation({ source: makeSource(status), immediate: true })
    return { realtime, self: useSelfLocationStatus(realtime, t) }
  })
  if (!inside) throw new Error('effect scope returned nothing')
  return inside
}

afterEach(() => {
  vi.useRealTimers()
})

describe('useSelfLocationStatus', () => {
  it('reads the tracking fix as the status line with the fix time', async () => {
    const { realtime, self } = setup('ok')
    await vi.waitFor(() => expect(realtime.status.value).toBe('tracking'))
    expect(self.titleText.value).toBe('我的实时位置 11:02:03')
    expect(self.canRetry.value).toBe(false)
  })

  it('shows the waiting text for a tracking loop without a fix and offers retry', async () => {
    const { realtime, self } = setup('no-fix')
    await vi.waitFor(() => expect(realtime.status.value).toBe('tracking'))
    expect(self.titleText.value).toBe('正在获取我的位置…')
    expect(self.canRetry.value).toBe(true)
  })

  it('marks the denied state retryable with the denial text', async () => {
    const { realtime, self } = setup('denied')
    await vi.waitFor(() => expect(realtime.status.value).toBe('denied'))
    expect(self.titleText.value).toBe('定位权限未开启，请在系统设置中开启定位权限后，点此重试。')
    expect(self.canRetry.value).toBe(true)
  })

  it('marks an exhausted start as retryable with the error text', async () => {
    vi.useFakeTimers()
    const failing: RealtimeLocationSource = {
      async permissions() {
        return { granted: true }
      },
      async start() {
        return { errcode: 500, errmsg: 'boom' }
      },
      async get() {
        return { errcode: 0, errmsg: 'ok', data: { coordType: 'gcj02', location: null } }
      },
    }
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({ source: failing, immediate: true })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    for (let round = 0; round < 4; round++) {
      await vi.advanceTimersByTimeAsync(LOCATION_MIN_INTERVAL_MS)
    }
    expect(realtime.status.value).toBe('error')
    expect(self.titleText.value).toBe('定位未启动，可能是定位权限弹窗未处理，点击重试')
    expect(self.canRetry.value).toBe(true)
  })

  it('marks the idle stopped state retryable with the idle text', () => {
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({ source: makeSource('ok'), immediate: false })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    expect(realtime.status.value).toBe('idle')
    expect(self.titleText.value).toBe('我的位置未开始')
    expect(self.canRetry.value).toBe(true)
  })

  it('marks the unsupported state retryable with the idle text', () => {
    const scope = new EffectScope()
    const inside = scope.run(() => {
      // SAFETY: jsdom has no Android/iOS user agent and no debug bridge, so the
      // omitted source resolves to the unsupported status.
      const realtime = useRealtimeLocation({ immediate: true })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    expect(realtime.status.value).toBe('unsupported')
    expect(self.titleText.value).toBe('我的位置未开始')
    expect(self.canRetry.value).toBe(true)
  })

  it('keeps an in-flight start non-retryable', () => {
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({
        source: {
          async permissions() {
            return { granted: true }
          },
          start(): Promise<StartLocationRes> {
            return new Promise(() => {})
          },
          async get() {
            return { errcode: 0, errmsg: 'ok', data: { coordType: 'gcj02', location: null } }
          },
        },
        immediate: true,
      })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    expect(realtime.status.value).toBe('starting')
    expect(self.titleText.value).toBe('正在获取我的位置…')
    expect(self.canRetry.value).toBe(false)
  })

  it('offers retry for denied after a fix when permission is revoked mid-poll', async () => {
    vi.useFakeTimers()
    let denied = false
    const source: RealtimeLocationSource = {
      async permissions() {
        return { granted: true }
      },
      async start() {
        return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
      },
      async get() {
        if (denied) return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' }
        return {
          errcode: 0,
          errmsg: 'ok',
          data: {
            coordType: 'gcj02',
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
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({ source, immediate: true })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    await vi.advanceTimersByTimeAsync(0)
    expect(realtime.status.value).toBe('tracking')
    expect(realtime.point.value).not.toBeNull()

    denied = true
    await vi.advanceTimersByTimeAsync(LOCATION_MIN_INTERVAL_MS)

    expect(realtime.status.value).toBe('denied')
    expect(realtime.point.value).not.toBeNull()
    expect(self.canRetry.value).toBe(true)
  })

  it('offers retry for error after a fix when a restart fails', async () => {
    vi.useFakeTimers()
    let failStart = false
    const source: RealtimeLocationSource = {
      async permissions() {
        return { granted: true }
      },
      async start() {
        if (failStart) return { errcode: 500, errmsg: 'boom' }
        return { errcode: 0, errmsg: 'ok', data: { interval: 5_000, time: 30_000 } }
      },
      async get() {
        return {
          errcode: 0,
          errmsg: 'ok',
          data: {
            coordType: 'gcj02',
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
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({ source, immediate: true })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    await vi.advanceTimersByTimeAsync(0)
    expect(realtime.point.value).not.toBeNull()

    failStart = true
    self.restart()
    for (let round = 0; round < 4; round++) {
      await vi.advanceTimersByTimeAsync(LOCATION_MIN_INTERVAL_MS)
    }

    expect(realtime.status.value).toBe('error')
    expect(realtime.point.value).not.toBeNull()
    expect(self.canRetry.value).toBe(true)
  })

  it('restarts a tracking loop through stop and a second start', async () => {
    const starts: number[] = []
    const stops: number[] = []
    const scope = new EffectScope()
    const inside = scope.run(() => {
      const realtime = useRealtimeLocation({
        source: makeSource('no-fix', { starts, stops }),
        immediate: true,
      })
      return { realtime, self: useSelfLocationStatus(realtime, t) }
    })
    if (!inside) throw new Error('effect scope returned nothing')
    const { realtime, self } = inside
    await vi.waitFor(() => expect(realtime.status.value).toBe('tracking'))
    expect(starts).toHaveLength(1)

    self.restart()
    await flushMicrotasks()
    expect(stops).toHaveLength(1)
    expect(starts).toHaveLength(2)
  })
})

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve()
  await Promise.resolve()
}
