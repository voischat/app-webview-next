// @vitest-environment jsdom
import { EffectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { enableDebugBridge, type DebugSimulator } from '@vois/webview-bridge/debug'
import { useRealtimeLocation, type RealtimeLocationSource } from './useRealtimeLocation'

vi.mock('~/composables/useWebviewBridge', () => ({ whenWebviewBridge: async () => null }))
vi.mock('~/composables/useWebviewDebug', () => ({ isWebviewDebug: vi.fn(() => true) }))
vi.mock('~/bridge/feature-bridge', () => ({
  probeFeatureSupport: vi.fn(async () => {}),
  featureSupported: () => true,
}))

import type { GetLocationRes, GetPermissionsRes, StartLocationRes } from '@vois/webview-bridge'

interface SimRequestData {
  [key: string]: string | number | readonly string[]
}

function answer<T>(simulator: DebugSimulator, type: string, data: SimRequestData): Promise<T> {
  return new Promise((resolve) => {
    simulator.call(type, data, (raw) => {
      // SAFETY: the simulator's own JSON answer for this protocol; the
      // response types mirror the contract shapes the simulator implements.
      resolve(JSON.parse(raw) as T)
    })
  })
}

function simSource(simulator: DebugSimulator, stats: { gets: number }): RealtimeLocationSource {
  return {
    async permissions() {
      const res = await answer<GetPermissionsRes>(simulator, 'get-permissions', {
        params: ['location'],
      })
      return res.errcode === 0 ? { granted: Boolean(res.data?.location) } : null
    },
    async start(intervalMs: number, timeMs: number) {
      return answer<StartLocationRes>(simulator, 'start-location', {
        interval: intervalMs,
        time: timeMs,
      })
    },
    async get() {
      stats.gets += 1
      return answer<GetLocationRes>(simulator, 'get-location', {})
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('useRealtimeLocation over the debug simulator', () => {
  it('polls calmly with no scripted fix: start opens the session, reads answer location:null', async () => {
    const simulator = enableDebugBridge(undefined, true)!
    const stats = { gets: 0 }
    const scope = new EffectScope()
    const rt = scope.run(() =>
      useRealtimeLocation({ source: simSource(simulator, stats), immediate: true }),
    )!

    await vi.waitFor(() => expect(rt.status.value).toBe('tracking'), { timeout: 5000 })
    const getsAtStart = stats.gets
    await new Promise((resolve) => setTimeout(resolve, 300))

    const finalGets = stats.gets
    const finalStatus = rt.status.value
    scope.stop()
    expect(getsAtStart).toBe(1)
    expect(finalGets).toBe(getsAtStart)
    expect(finalStatus).toBe('tracking')
  })

  it('surfaces a scripted fix on the first poll and keeps the interval cadence', async () => {
    const simulator = enableDebugBridge(undefined, true)!
    simulator.setLocation({ latitude: 22.63, longitude: 114.07 })
    const stats = { gets: 0 }
    const scope = new EffectScope()
    const rt = scope.run(() =>
      useRealtimeLocation({ source: simSource(simulator, stats), immediate: true }),
    )!

    await vi.waitFor(() => expect(rt.point.value).not.toBeNull(), { timeout: 5000 })
    const getsAtFirstFix = stats.gets
    await new Promise((resolve) => setTimeout(resolve, 300))

    const finalGets = stats.gets
    scope.stop()
    expect(getsAtFirstFix).toBe(1)
    expect(finalGets).toBe(getsAtFirstFix)
    expect(rt.point.value).toMatchObject({ latitude: 22.63, longitude: 114.07 })
  })

  it('answers denied without spinning when the location permission is scripted off', async () => {
    const simulator = enableDebugBridge(undefined, true)!
    simulator.setPermissions({ location: false })
    const stats = { gets: 0 }
    const scope = new EffectScope()
    const rt = scope.run(() =>
      useRealtimeLocation({ source: simSource(simulator, stats), immediate: true }),
    )!

    await vi.waitFor(() => expect(rt.status.value).toBe('denied'), { timeout: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 200))

    const finalGets = stats.gets
    scope.stop()
    expect(finalGets).toBe(0)
  })
})
