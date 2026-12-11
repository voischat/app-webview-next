import type { RealtimeLocationSource } from '~/composables/useRealtimeLocation'
import type { BridgeLocation } from '~/utils/bridge/location-bridge'

const INTERVAL_MS = 5_000
const TIME_MS = 30_000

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
