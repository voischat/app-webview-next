import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import type { BridgeLocation } from '~/utils/bridge/location-bridge'

/** Native's clamp floor for a start-location session; the loop's one poll fits. */
const INTERVAL_MS = 5_000
const TIME_MS = 30_000

/** A location transport that always reports `fix`, so a page can render it. */
export function createFakeLocationSource(fix: BridgeLocation): RealtimeLocationSource {
  return {
    async permissions() {
      return { granted: true }
    },
    async start() {
      return { errcode: 0, errmsg: 'ok', data: { interval: INTERVAL_MS, time: TIME_MS } }
    },
    async get() {
      return {
        errcode: 0,
        errmsg: 'ok',
        data: { coordType: 'gcj02', location: fix },
      }
    },
  }
}
