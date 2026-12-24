import { onScopeDispose, shallowRef, ref, type Ref, type ShallowRef } from 'vue'
import { useEventListener } from '@vueuse/core'
import { isSupportBridge } from '@vois/webview-bridge'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import {
  LOCATION_ERR_INVALID,
  LOCATION_ERR_PERMISSION_DENIED,
  LOCATION_PERMISSION,
  LOCATION_MAX_TIME_MS,
  LOCATION_MIN_INTERVAL_MS,
  type BridgeLocation,
  type GetLocationRes,
  type GetPermissionsRes,
  type StartLocationRes,
} from '~/bridge/location-bridge'
import { wgs84ToGcj02 } from '~/utils/geo/coords'

type RealtimeLocationStatus = 'idle' | 'starting' | 'tracking' | 'denied' | 'unsupported' | 'error'

type RealtimePermission = 'unknown' | 'granted' | 'denied'

export interface RealtimeLocationSource {
  permissions(): Promise<{ granted: boolean } | null>
  start(intervalMs: number, timeMs: number): Promise<StartLocationRes>
  get(): Promise<GetLocationRes>
  stop?(): void
}

const PERMISSION_TIMEOUT_MS = 5_000
const GET_TIMEOUT_MS = 5_000
const START_TIMEOUT_MS = 90_000
const MAX_START_RETRIES = 3
const MAX_PERMISSION_WAIT_RETRIES = 12

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ])
}

function bridgeSource(): RealtimeLocationSource {
  return {
    async permissions() {
      try {
        const bridge = await whenWebviewBridge()
        if (!bridge) return null
        // SAFETY: the protocol map declares this response shape for 'get-permissions'.
        const response = (await bridge.request('get-permissions', {
          params: [LOCATION_PERMISSION],
        })) as GetPermissionsRes
        if (response.errcode !== 0) return null
        const granted = response.data?.[LOCATION_PERMISSION]
        if (granted === undefined) return null
        return { granted }
      } catch {
        return null
      }
    },
    async start(intervalMs, timeMs) {
      const bridge = await whenWebviewBridge()
      if (!bridge) throw new Error('bridge unavailable')
      const response = await bridge.request('start-location', {
        interval: intervalMs,
        time: timeMs,
      })
      // SAFETY: the protocol map declares this response shape for 'start-location'.
      return response as StartLocationRes
    },
    async get() {
      const bridge = await whenWebviewBridge()
      if (!bridge) throw new Error('bridge unavailable')
      const response = await bridge.request('get-location', {})
      // SAFETY: the protocol map declares this response shape for 'get-location'.
      return response as GetLocationRes
    },
  }
}

export function debugLocationSource(center: { lng: number; lat: number }): RealtimeLocationSource {
  const startedAt = { current: 0 }
  return {
    async permissions() {
      return { granted: true }
    },
    async start() {
      startedAt.current = Date.now()
      return { errcode: 0, errmsg: 'debug', data: { interval: 3_000, time: 30_000 } }
    },
    async get() {
      if (!startedAt.current)
        return { errcode: LOCATION_ERR_INVALID, errmsg: 'location not running' }
      if (Date.now() - startedAt.current > 30_000) {
        return { errcode: LOCATION_ERR_INVALID, errmsg: 'location not running' }
      }
      const angle = ((Date.now() - startedAt.current) / 10_000) * 2 * Math.PI
      const radius = 0.002
      return {
        errcode: 0,
        errmsg: 'debug',
        data: {
          coordType: 'gcj02',
          location: {
            latitude: center.lat + radius * Math.sin(angle),
            longitude: center.lng + radius * Math.cos(angle),
            altitude: null,
            accuracy: 20,
            speed: 1.5,
            bearing: null,
            time: Date.now(),
            name: null,
            address: null,
          },
        },
      }
    },
  }
}

export interface UseRealtimeLocationOptions {
  intervalMs?: number
  timeMs?: number
  source?: RealtimeLocationSource
  immediate?: boolean
}

const GEO_ERR_PERMISSION_DENIED = 1

export function browserLocationSource(): RealtimeLocationSource | null {
  if (!('geolocation' in navigator)) return null

  let watchId: number | null = null
  let last: BridgeLocation | null = null
  let denied = false
  let settleStart: ((res: StartLocationRes) => void) | null = null

  function settle(res: StartLocationRes): void {
    settleStart?.(res)
    settleStart = null
  }

  function toFix(position: GeolocationPosition): BridgeLocation {
    const converted = wgs84ToGcj02(position.coords.longitude, position.coords.latitude)
    const heading = position.coords.heading
    return {
      latitude: converted.lat,
      longitude: converted.lng,
      altitude: position.coords.altitude ?? null,
      accuracy: position.coords.accuracy,
      speed: position.coords.speed ?? null,
      bearing: heading == null || Number.isNaN(heading) ? null : heading,
      time: position.timestamp,
      name: null,
      address: null,
    }
  }

  return {
    async permissions() {
      try {
        const status = await navigator.permissions.query({ name: 'geolocation' })
        if (status.state === 'granted') return { granted: true }
        if (status.state === 'denied') return { granted: false }
        return null
      } catch {
        return null
      }
    },
    async start(intervalMs, timeMs) {
      const echo: StartLocationRes = {
        errcode: 0,
        errmsg: 'browser',
        data: { interval: intervalMs, time: timeMs },
      }
      if (watchId != null) return echo
      last = null
      denied = false
      return new Promise<StartLocationRes>((resolve) => {
        settleStart = resolve
        watchId = navigator.geolocation.watchPosition(
          (position) => {
            last = toFix(position)
            settle(echo)
          },
          (error) => {
            if (error.code !== GEO_ERR_PERMISSION_DENIED) {
              settle(echo)
              return
            }
            denied = true
            if (watchId != null) {
              navigator.geolocation.clearWatch(watchId)
              watchId = null
            }
            settle({ errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: error.message })
          },
          { enableHighAccuracy: true, maximumAge: intervalMs },
        )
      })
    },
    async get() {
      if (denied) return { errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'permission denied' }
      if (watchId == null) return { errcode: LOCATION_ERR_INVALID, errmsg: 'location not running' }
      return { errcode: 0, errmsg: 'browser', data: { coordType: 'gcj02', location: last } }
    },
    stop() {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId)
        watchId = null
      }
      settle({ errcode: LOCATION_ERR_INVALID, errmsg: 'stopped' })
    },
  }
}

export interface UseRealtimeLocation {
  status: Ref<RealtimeLocationStatus>
  point: ShallowRef<BridgeLocation | null>
  coordType: Ref<'gcj02' | 'wgs84'>
  permission: Ref<RealtimePermission>
  start: () => void
  stop: () => void
}

export function useRealtimeLocation(options: UseRealtimeLocationOptions = {}): UseRealtimeLocation {
  const intervalMs = Math.max(
    LOCATION_MIN_INTERVAL_MS,
    options.intervalMs ?? LOCATION_MIN_INTERVAL_MS,
  )
  const timeMs = Math.min(LOCATION_MAX_TIME_MS, options.timeMs ?? 30_000)
  const source = options.source ?? (isSupportBridge() ? bridgeSource() : null)

  const status = ref<RealtimeLocationStatus>('idle')
  const point = shallowRef<BridgeLocation | null>(null)
  const coordType = ref<'gcj02' | 'wgs84'>('gcj02')
  const permission = ref<RealtimePermission>('unknown')

  let running = false
  let session = { interval: intervalMs, time: timeMs }
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let renewTimer: ReturnType<typeof setTimeout> | undefined
  let startRetries = 0
  let permissionWaitRetries = 0
  let generation = 0

  function clearTimers(): void {
    clearTimeout(pollTimer)
    clearTimeout(renewTimer)
    pollTimer = undefined
    renewTimer = undefined
  }

  function release(): void {
    clearTimers()
    source?.stop?.()
  }

  function scheduleRenewal(): void {
    clearTimeout(renewTimer)
    const delay = Math.max(session.interval, session.time - session.interval - 1_000)
    renewTimer = setTimeout(renew, delay)
  }

  async function renew(): Promise<void> {
    if (!running || status.value !== 'tracking') return
    const current = generation
    const response = await withTimeout(
      source!.start(session.interval, session.time),
      START_TIMEOUT_MS,
      null,
    )
    if (!running || current !== generation) return
    if (response && response.errcode === 0) scheduleRenewal()
  }

  async function poll(): Promise<void> {
    if (!running || status.value !== 'tracking') return
    const current = generation
    const response = await withTimeout(source!.get(), GET_TIMEOUT_MS, null)
    if (!running || current !== generation) return
    if (response === null) {
    } else if (response.errcode === LOCATION_ERR_PERMISSION_DENIED) {
      status.value = 'denied'
      running = false
      release()
      return
    } else if (response.errcode === 0) {
      const fix = response.data?.location ?? null
      coordType.value = response.data?.coordType === 'wgs84' ? 'wgs84' : 'gcj02'
      if (fix && (!point.value || fix.time >= point.value.time)) point.value = fix
    } else {
      void begin()
      return
    }
    clearTimeout(pollTimer)
    pollTimer = setTimeout(poll, session.interval)
  }

  async function refreshPermission(current: number): Promise<void> {
    if (!source) return
    const result = await withTimeout(source.permissions(), PERMISSION_TIMEOUT_MS, null)
    if (current !== generation) return
    permission.value = result === null ? 'unknown' : result.granted ? 'granted' : 'denied'
  }

  async function begin(): Promise<void> {
    if (!running || !source) return
    clearTimers()
    status.value = 'starting'
    const current = ++generation
    void refreshPermission(current)
    const response = await withTimeout(source.start(intervalMs, timeMs), START_TIMEOUT_MS, null)
    if (!running || current !== generation) return
    if (response === null) {
      status.value = 'error'
      running = false
      release()
      return
    }
    if (response.errcode === LOCATION_ERR_PERMISSION_DENIED) {
      status.value = 'denied'
      running = false
      release()
      return
    }
    if (response.errcode !== 0) {
      const dialogPending = response.errmsg.includes('permission request in progress')
      if (dialogPending && permissionWaitRetries < MAX_PERMISSION_WAIT_RETRIES) {
        permissionWaitRetries += 1
        clearTimeout(pollTimer)
        pollTimer = setTimeout(begin, intervalMs * 2)
        return
      }
      if (!dialogPending && startRetries < MAX_START_RETRIES) {
        startRetries += 1
        clearTimeout(pollTimer)
        pollTimer = setTimeout(begin, intervalMs)
        return
      }
      status.value = 'error'
      running = false
      release()
      return
    }
    startRetries = 0
    permissionWaitRetries = 0
    session = {
      interval: response.data?.interval ?? intervalMs,
      time: response.data?.time ?? timeMs,
    }
    status.value = 'tracking'
    scheduleRenewal()
    void poll()
  }

  function start(): void {
    if (!source) {
      status.value = 'unsupported'
      return
    }
    if (running) return
    startRetries = 0
    permissionWaitRetries = 0
    running = true
    void begin()
  }

  function stop(): void {
    if (!running) return
    running = false
    generation += 1
    release()
    status.value = 'idle'
  }

  if (options.immediate) start()

  useEventListener(document, 'visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      stop()
    } else if (status.value !== 'denied' && status.value !== 'unsupported' && !running) {
      start()
    }
  })
  onScopeDispose(stop)

  return { status, point, coordType, permission, start, stop }
}

function debugGeolocationOverride(): boolean {
  const layers = [new URLSearchParams(window.location.search)]
  const separator = window.location.hash.indexOf('?')
  if (separator >= 0) layers.push(new URLSearchParams(window.location.hash.slice(separator + 1)))
  let asked: string | null = null
  for (const query of layers) asked = query.get('location-source') ?? asked
  return asked === 'geolocation'
}

export function createPageLocationSource(center: {
  lng: number
  lat: number
}): RealtimeLocationSource | null {
  if (isWebviewDebug() && debugGeolocationOverride()) return browserLocationSource()
  if (isSupportBridge()) return bridgeSource()
  if (import.meta.env.DEV || isWebviewDebug()) return debugLocationSource(center)
  return browserLocationSource()
}
