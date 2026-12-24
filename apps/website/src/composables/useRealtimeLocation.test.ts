import { EffectScope } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  browserLocationSource,
  createPageLocationSource,
  debugLocationSource,
  useRealtimeLocation,
} from './useRealtimeLocation'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { wgs84ToGcj02 } from '~/utils/geo/coords'
import {
  LOCATION_ERR_INVALID,
  LOCATION_ERR_PERMISSION_DENIED,
  type BridgeLocation,
  type GetLocationRes,
  type StartLocationRes,
} from '~/bridge/location-bridge'

vi.mock('~/composables/useWebviewBridge', () => ({ whenWebviewBridge: vi.fn(async () => null) }))
vi.mock('~/composables/useWebviewDebug', () => ({ isWebviewDebug: vi.fn(() => false) }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.mocked(isWebviewDebug).mockReset()
  vi.mocked(whenWebviewBridge).mockClear()
})

const ok = <T>(data: T) => ({ errcode: 0, errmsg: 'ok', data })

function fix(time: number): BridgeLocation {
  return {
    latitude: 31.2,
    longitude: 121.4,
    altitude: null,
    accuracy: 20,
    speed: 1.5,
    bearing: null,
    time,
    name: null,
    address: null,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function fakeSource() {
  return {
    permissions: vi.fn(async (): Promise<{ granted: boolean } | null> => ({ granted: true })),
    start: vi.fn(async (_interval: number, _time: number): Promise<StartLocationRes> =>
      ok({ interval: _interval, time: _time }),
    ),
    get: vi.fn(async (): Promise<GetLocationRes> => ok({ location: fix(1000) })),
    stop: vi.fn(),
  }
}

const GEO_ERR_PERMISSION_DENIED = 1
const GEO_ERR_POSITION_UNAVAILABLE = 2

function fakeGeolocation() {
  const watches: Array<{
    onFix: (position: GeolocationPosition) => void
    onError: (error: GeolocationPositionError) => void
    options: PositionOptions
  }> = []
  const cleared: number[] = []
  let nextId = 1
  return {
    watches,
    cleared,
    watchPosition: vi.fn(
      (
        onFix: (position: GeolocationPosition) => void,
        onError: (error: GeolocationPositionError) => void,
        options: PositionOptions,
      ) => {
        watches.push({ onFix, onError, options })
        return nextId++
      },
    ),
    clearWatch: vi.fn((id: number) => {
      cleared.push(id)
    }),
  }
}

type FakeGeolocation = ReturnType<typeof fakeGeolocation>

const DESKTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Vitest'
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 13; Mobile) Vitest'

function permissionStatus(state: PermissionState) {
  // SAFETY: the source only reads `state` off the status object.
  return Promise.resolve({ state } as PermissionStatus)
}

function permissionsApi(state: PermissionState | 'throw'): Permissions {
  const query = ({ name }: { name: string }) => {
    if (state === 'throw') throw new Error(`unsupported query ${name}`)
    return permissionStatus(state)
  }
  // SAFETY: the source only calls query({name:'geolocation'}).
  const permissions = { query } as Permissions
  return permissions
}

function stubNavigator(geo: FakeGeolocation, permissions?: Permissions) {
  const stubbed = { geolocation: geo, permissions, userAgent: DESKTOP_UA }
  if (!permissions) delete stubbed.permissions
  vi.stubGlobal('navigator', stubbed)
}

function stubLocation(search: string, hash: string) {
  vi.stubGlobal('window', { location: { search, hash } })
}

function fireFix(geo: FakeGeolocation, lng: number, lat: number, time: number): void {
  // SAFETY: the watch callback only reads coords and timestamp; a full
  // GeolocationPosition adds nothing the source could observe.
  const position = {
    coords: {
      longitude: lng,
      latitude: lat,
      altitude: 12.5,
      accuracy: 20,
      speed: 1.5,
      heading: 45,
    },
    timestamp: time,
  } as GeolocationPosition
  geo.watches.at(-1)!.onFix(position)
}

function fireError(geo: FakeGeolocation, code: number, message: string): void {
  // SAFETY: the error callback only reads code and message.
  const error = { code, message } as GeolocationPositionError
  geo.watches.at(-1)!.onError(error)
}

const flush = () => vi.advanceTimersByTimeAsync(0)

class FakeDocument extends EventTarget {
  visibilityState: 'visible' | 'hidden' = 'visible'
}

let doc: FakeDocument

beforeEach(() => {
  doc = new FakeDocument()
  vi.stubGlobal('document', doc)
  vi.useFakeTimers()
})

function setup(...args: Parameters<typeof useRealtimeLocation>) {
  const scope = new EffectScope()
  const api = scope.run(() => useRealtimeLocation(...args))
  if (!api) throw new Error('effect scope returned nothing')
  return { scope, api }
}

describe('useRealtimeLocation', () => {
  it('opens a session with the defaults, then polls as soon as it tracks', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source })

    expect(api.status.value).toBe('idle')
    api.start()
    await flush()

    expect(api.status.value).toBe('tracking')
    expect(api.permission.value).toBe('granted')
    expect(source.start).toHaveBeenCalledOnce()
    expect(source.start).toHaveBeenCalledWith(5000, 30000)
    expect(source.get).toHaveBeenCalledOnce()
    expect(api.point.value).toEqual(fix(1000))
    scope.stop()
  })

  it('clamps the request into native bounds before sending start', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source, intervalMs: 1000, timeMs: 120000 })

    api.start()
    await flush()

    expect(source.start).toHaveBeenCalledOnce()
    expect(source.start).toHaveBeenCalledWith(5000, 60000)
    scope.stop()
  })

  it('keeps the newest fix and rides out stale answers and null ones', async () => {
    const source = fakeSource()
    const first = fix(1000)
    source.get
      .mockResolvedValueOnce(ok({ location: first }))
      .mockResolvedValueOnce(ok({ location: fix(500) }))
      .mockResolvedValueOnce(ok({ location: null }))
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(api.point.value).toEqual(first)

    await vi.advanceTimersByTimeAsync(5000)
    expect(api.point.value).toEqual(first)

    await vi.advanceTimersByTimeAsync(5000)
    expect(api.point.value).toEqual(first)
    expect(source.get).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('reopens the session when get reports it expired', async () => {
    const source = fakeSource()
    source.get
      .mockResolvedValueOnce(ok({ location: fix(1000) }))
      .mockResolvedValueOnce({ errcode: LOCATION_ERR_INVALID, errmsg: 'expired' })
      .mockResolvedValue(ok({ location: fix(2000) }))
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(source.start).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(5000)

    expect(source.start).toHaveBeenCalledTimes(2)
    expect(source.start).toHaveBeenLastCalledWith(5000, 30000)
    expect(api.status.value).toBe('tracking')
    expect(api.point.value).toEqual(fix(2000))
    expect(source.get).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('sends start-location even while permissions report denied', async () => {
    const source = fakeSource()
    source.permissions.mockResolvedValue({ granted: false })
    let resolveStart: (v: StartLocationRes) => void = () => {}
    source.start.mockImplementationOnce(() => new Promise((r) => (resolveStart = r)))
    const { scope, api } = setup({ source })

    api.start()
    await flush()

    expect(source.start).toHaveBeenCalledOnce()
    expect(api.status.value).toBe('starting')
    expect(api.permission.value).toBe('denied')

    resolveStart(ok({ interval: 5000, time: 30000 }))
    await flush()
    expect(api.status.value).toBe('tracking')
    scope.stop()
  })

  it('stops after a native 1001 and revives on an explicit retry', async () => {
    const source = fakeSource()
    source.start.mockResolvedValue({
      errcode: LOCATION_ERR_PERMISSION_DENIED,
      errmsg: 'denied',
    })
    const { scope, api } = setup({ source })

    api.start()
    await flush()

    expect(api.status.value).toBe('denied')
    expect(source.start).toHaveBeenCalledOnce()
    expect(source.get).not.toHaveBeenCalled()

    source.start.mockResolvedValue(ok({ interval: 5000, time: 30000 }))
    api.start()
    await flush()

    expect(api.status.value).toBe('tracking')
    expect(source.start).toHaveBeenCalledTimes(2)
    expect(source.get).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('skips the refocus round after a denial until the user retries', async () => {
    const source = fakeSource()
    source.start.mockResolvedValue({
      errcode: LOCATION_ERR_PERMISSION_DENIED,
      errmsg: 'denied',
    })
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(api.status.value).toBe('denied')

    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()

    expect(api.status.value).toBe('denied')
    expect(source.start).toHaveBeenCalledOnce()

    source.start.mockResolvedValue(ok({ interval: 5000, time: 30000 }))
    api.start()
    await flush()
    expect(api.status.value).toBe('tracking')
    scope.stop()
  })

  it('treats an unavailable permission answer as unknown and still tracks', async () => {
    const source = fakeSource()
    source.permissions.mockResolvedValue(null)
    const { scope, api } = setup({ source })

    api.start()
    await flush()

    expect(api.status.value).toBe('tracking')
    expect(api.permission.value).toBe('unknown')
    expect(source.start).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('revives from the error state: a retry start reaches the bridge again', async () => {
    const source = fakeSource()
    source.start.mockResolvedValue({ errcode: LOCATION_ERR_INVALID, errmsg: 'refused' })
    const { scope, api } = setup({ source })

    api.start()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.status.value).toBe('error')
    expect(source.start).toHaveBeenCalledTimes(4)

    source.start.mockResolvedValue(ok({ interval: 5000, time: 30000 }))
    api.start()
    await flush()

    expect(api.status.value).toBe('tracking')
    expect(source.start).toHaveBeenCalledTimes(5)
    scope.stop()
  })

  it('drops a get answer from a stopped session after a restart', async () => {
    const source = fakeSource()
    const staleGet = deferred<GetLocationRes>()
    source.get.mockImplementationOnce(() => staleGet.promise)
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(api.status.value).toBe('tracking')
    api.stop()
    api.start()
    await flush()
    expect(source.get).toHaveBeenCalledTimes(2)
    expect(api.point.value).toEqual(fix(1000))

    staleGet.resolve(ok({ location: fix(2000) }))
    await flush()
    expect(api.point.value).toEqual(fix(1000))

    await vi.advanceTimersByTimeAsync(5000)
    expect(source.get).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('ignores a denied get answer from a stopped session after a restart', async () => {
    const source = fakeSource()
    const staleGet = deferred<GetLocationRes>()
    source.get.mockImplementationOnce(() => staleGet.promise)
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    api.stop()
    api.start()
    await flush()
    expect(api.status.value).toBe('tracking')

    staleGet.resolve({ errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' })
    await flush()

    expect(api.status.value).toBe('tracking')
    scope.stop()
  })

  it('clears the old renewal timer when get reports expiry', async () => {
    const source = fakeSource()
    source.get.mockResolvedValueOnce({ errcode: LOCATION_ERR_INVALID, errmsg: 'expired' })
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(source.start).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(24_000)
    expect(source.start).toHaveBeenCalledTimes(3)
    scope.stop()
  })

  it('restores the retry budget on an explicit retry after error', async () => {
    const source = fakeSource()
    source.start.mockResolvedValue({ errcode: LOCATION_ERR_INVALID, errmsg: 'refused' })
    const { scope, api } = setup({ source })

    api.start()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.status.value).toBe('error')
    expect(source.start).toHaveBeenCalledTimes(4)

    source.start
      .mockResolvedValueOnce({ errcode: LOCATION_ERR_INVALID, errmsg: 'refused' })
      .mockResolvedValue(ok({ interval: 5000, time: 30000 }))
    api.start()
    await flush()
    expect(api.status.value).toBe('starting')
    expect(source.start).toHaveBeenCalledTimes(5)

    await vi.advanceTimersByTimeAsync(5000)
    expect(api.status.value).toBe('tracking')
    expect(source.start).toHaveBeenCalledTimes(6)
    scope.stop()
  })

  it('stops polling for good once stop clears the timers', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(api.status.value).toBe('tracking')
    expect(source.get).toHaveBeenCalledTimes(1)

    api.stop()
    expect(api.status.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(60000)

    expect(source.get).toHaveBeenCalledTimes(1)
    expect(source.start).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('suspends while the page hides and restarts on return', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(source.get).toHaveBeenCalledTimes(1)

    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(api.status.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(60000)
    expect(source.get).toHaveBeenCalledTimes(1)

    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(api.status.value).toBe('tracking')
    expect(source.start).toHaveBeenCalledTimes(2)
    expect(source.get).toHaveBeenCalledTimes(2)
    scope.stop()
  })

  it('stops when the owning scope is disposed', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source })

    api.start()
    await flush()
    expect(source.get).toHaveBeenCalledTimes(1)

    scope.stop()
    expect(api.status.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(60000)

    expect(source.get).toHaveBeenCalledTimes(1)
    expect(source.start).toHaveBeenCalledOnce()
  })
})

describe('debugLocationSource', () => {
  it('refuses get before start, circles the center after, and expires', async () => {
    const source = debugLocationSource({ lng: 121.4, lat: 31.2 })

    await expect(source.permissions()).resolves.toEqual({ granted: true })
    await expect(source.get()).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })

    await expect(source.start(5000, 30000)).resolves.toMatchObject({ errcode: 0 })
    const answer = await source.get()
    expect(answer.errcode).toBe(0)
    expect(answer.data?.location).toMatchObject({
      latitude: expect.closeTo(31.2, 5),
      longitude: expect.closeTo(121.402, 5),
    })

    vi.advanceTimersByTime(30001)
    await expect(source.get()).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })
  })
})

describe('browserLocationSource', () => {
  it('returns null when the browser exposes no geolocation', () => {
    vi.stubGlobal('navigator', {})
    expect(browserLocationSource()).toBeNull()
  })

  it('holds start while the prompt is unanswered and releases on the first fix', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const start = source.start(5000, 30000)
    fireFix(geo, 114.0668, 22.6305, 1000)
    await expect(start).resolves.toMatchObject({ errcode: 0, errmsg: 'browser' })

    expect(geo.watches.length).toBe(1)
    expect(geo.watches[0]!.options).toEqual({ enableHighAccuracy: true, maximumAge: 5000 })

    const answer = await source.get()
    const golden = wgs84ToGcj02(114.0668, 22.6305)
    expect(answer.data?.coordType).toBe('gcj02')
    expect(answer.data?.location).toEqual({
      latitude: golden.lat,
      longitude: golden.lng,
      altitude: 12.5,
      accuracy: 20,
      speed: 1.5,
      bearing: 45,
      time: 1000,
      name: null,
      address: null,
    })
  })

  it('answers get with no fix as 0 and null, and with no watch as invalid', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const start = source.start(5000, 30000)
    fireError(geo, GEO_ERR_POSITION_UNAVAILABLE, 'unavailable')
    await expect(start).resolves.toMatchObject({ errcode: 0 })

    await expect(source.get()).resolves.toMatchObject({
      errcode: 0,
      data: { coordType: 'gcj02', location: null },
    })

    source.stop?.()
    await expect(source.get()).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })
  })

  it('settles a denied start with 1001, kills the watch, and re-registers on retry', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const denied = source.start(5000, 30000)
    fireError(geo, GEO_ERR_PERMISSION_DENIED, 'User denied Geolocation')
    await expect(denied).resolves.toMatchObject({ errcode: LOCATION_ERR_PERMISSION_DENIED })
    expect(geo.cleared).toEqual([1])
    await expect(source.get()).resolves.toMatchObject({ errcode: LOCATION_ERR_PERMISSION_DENIED })

    const retry = source.start(5000, 30000)
    fireFix(geo, 121.4, 31.2, 2000)
    await expect(retry).resolves.toMatchObject({ errcode: 0 })
    expect(geo.watchPosition).toHaveBeenCalledTimes(2)
    await expect(source.get()).resolves.toMatchObject({ errcode: 0 })
  })

  it('echoes a renewal while watching without re-registering the watch', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const start = source.start(5000, 30000)
    fireFix(geo, 114.0668, 22.6305, 1000)
    await start

    await expect(source.start(5000, 30000)).resolves.toMatchObject({
      errcode: 0,
      data: { interval: 5000, time: 30000 },
    })
    expect(geo.watchPosition).toHaveBeenCalledOnce()
  })

  it('stop clears the watch, unblocks a held start, and starts a fresh fix cache', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const settled = source.start(5000, 30000)
    fireFix(geo, 114.0668, 22.6305, 1000)
    await settled

    source.stop?.()
    expect(geo.cleared).toEqual([1])

    const held = source.start(5000, 30000)
    source.stop?.()
    await expect(held).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })

    await expect(source.get()).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })
    const restart = source.start(5000, 30000)
    fireFix(geo, 116.4, 39.9, 3000)
    await restart
    const answer = await source.get()
    expect(answer.data?.location?.latitude).toBe(wgs84ToGcj02(116.4, 39.9).lat)
  })

  it('maps the permission query for granted, denied, prompt, and a throw', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo, permissionsApi('granted'))
    await expect(browserLocationSource()!.permissions()).resolves.toEqual({ granted: true })

    stubNavigator(geo, permissionsApi('denied'))
    await expect(browserLocationSource()!.permissions()).resolves.toEqual({ granted: false })

    stubNavigator(geo, permissionsApi('prompt'))
    await expect(browserLocationSource()!.permissions()).resolves.toBeNull()

    stubNavigator(geo, permissionsApi('throw'))
    await expect(browserLocationSource()!.permissions()).resolves.toBeNull()
  })

  it('answers a pending start with -1 once stop settles it', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!

    const held = source.start(5000, 30000)
    source.stop?.()
    await expect(held).resolves.toMatchObject({ errcode: LOCATION_ERR_INVALID })
    expect(geo.clearWatch).toHaveBeenCalledOnce()
  })
})

describe('useRealtimeLocation with the browser source', () => {
  function setupBrowser() {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!
    const { scope, api } = setup({ source })
    return { geo, source, scope, api }
  }

  it('stays starting while the prompt is unanswered, then tracks the first fix', async () => {
    const { geo, scope, api } = setupBrowser()

    api.start()
    await flush()
    expect(api.status.value).toBe('starting')
    expect(api.point.value).toBeNull()

    fireFix(geo, 114.0668, 22.6305, 1000)
    await flush()
    expect(api.status.value).toBe('tracking')
    expect(api.coordType.value).toBe('gcj02')
    const golden = wgs84ToGcj02(114.0668, 22.6305)
    expect(api.point.value).toMatchObject({ longitude: golden.lng, latitude: golden.lat })

    await vi.advanceTimersByTimeAsync(26_000)
    expect(api.status.value).toBe('tracking')
    expect(geo.watchPosition).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('opens the session on a transient error and never spins the reopen path', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    const source = browserLocationSource()!
    const starts = vi.spyOn(source, 'start')
    const { scope, api } = setup({ source })

    api.start()
    fireError(geo, GEO_ERR_POSITION_UNAVAILABLE, 'unavailable')
    await flush()
    expect(api.status.value).toBe('tracking')
    expect(starts).toHaveBeenCalledOnce()

    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.status.value).toBe('tracking')
    expect(api.point.value).toBeNull()
    expect(starts).toHaveBeenCalledOnce()
    scope.stop()
  })

  it('lands in denied on a code-1 error and re-registers the watch on retry', async () => {
    const { geo, scope, api } = setupBrowser()

    api.start()
    fireError(geo, GEO_ERR_PERMISSION_DENIED, 'User denied Geolocation')
    await flush()
    expect(api.status.value).toBe('denied')
    expect(geo.cleared).toEqual([1])

    api.start()
    expect(geo.watchPosition).toHaveBeenCalledTimes(2)
    fireFix(geo, 121.4, 31.2, 2000)
    await flush()
    expect(api.status.value).toBe('tracking')
    scope.stop()
  })

  it('clears the watch when the page hides and registers a fresh one on return', async () => {
    const { geo, scope, api } = setupBrowser()

    api.start()
    fireFix(geo, 114.0668, 22.6305, 1000)
    await flush()

    doc.visibilityState = 'hidden'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(geo.cleared).toEqual([1])

    doc.visibilityState = 'visible'
    doc.dispatchEvent(new Event('visibilitychange'))
    await flush()
    expect(geo.watchPosition).toHaveBeenCalledTimes(2)
    fireFix(geo, 114.0668, 22.6305, 3000)
    await flush()
    expect(api.status.value).toBe('tracking')
    scope.stop()
  })

  it('clears the watch from the poll denial path and from stop', async () => {
    const { geo, scope, api } = setupBrowser()

    api.start()
    fireFix(geo, 114.0668, 22.6305, 1000)
    await flush()
    fireError(geo, GEO_ERR_PERMISSION_DENIED, 'User denied Geolocation')
    await vi.advanceTimersByTimeAsync(5000)
    expect(api.status.value).toBe('denied')
    expect(geo.cleared).toEqual([1])

    api.start()
    fireFix(geo, 121.4, 31.2, 2000)
    await flush()
    api.stop()
    expect(geo.cleared).toEqual([1, 2])
    scope.stop()
  })
})

describe('the loop releasing its source', () => {
  it('calls stop at every halt: stop, the 1001 paths, and the terminal error', async () => {
    const source = fakeSource()
    const { scope, api } = setup({ source })

    api.stop()
    expect(source.stop).not.toHaveBeenCalled()

    source.start.mockResolvedValueOnce({
      errcode: LOCATION_ERR_PERMISSION_DENIED,
      errmsg: 'denied',
    })
    api.start()
    await flush()
    expect(source.stop).toHaveBeenCalledOnce()

    source.start.mockResolvedValueOnce(ok({ interval: 5000, time: 30000 }))
    source.get.mockResolvedValueOnce(ok({ location: fix(1000) }))
    api.start()
    await flush()
    source.get.mockResolvedValueOnce({ errcode: LOCATION_ERR_PERMISSION_DENIED, errmsg: 'denied' })
    await vi.advanceTimersByTimeAsync(5000)
    expect(source.stop).toHaveBeenCalledTimes(2)

    source.start.mockResolvedValue({ errcode: LOCATION_ERR_INVALID, errmsg: 'refused' })
    api.start()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(source.stop).toHaveBeenCalledTimes(3)
    scope.stop()
  })
})

describe('createPageLocationSource', () => {
  const center = { lng: 114.0668, lat: 22.6305 }

  it('prefers the bridge whenever the UA says an app WebView', async () => {
    const geo = fakeGeolocation()
    vi.stubGlobal('navigator', { geolocation: geo, userAgent: ANDROID_UA })
    stubLocation('', '#/devices/1/location')

    const source = createPageLocationSource(center)!
    await expect(source.start(5000, 30000)).rejects.toThrow('bridge unavailable')
    expect(geo.watchPosition).not.toHaveBeenCalled()
  })

  it('uses the bridge on an App build without get-feature-support', async () => {
    const geo = fakeGeolocation()
    vi.stubGlobal('navigator', { geolocation: geo, userAgent: ANDROID_UA })
    stubLocation('', '#/devices/1/location')
    const request = vi.fn(async () => ({
      errcode: 0,
      errmsg: '',
      data: { interval: 5000, time: 30000 },
    }))
    // SAFETY: the location source only calls request; the rest of the bridge is unobservable here.
    vi.mocked(whenWebviewBridge).mockResolvedValueOnce({ request } as never)

    const source = createPageLocationSource(center)!
    const started = source.start(5000, 30000)
    await flush()

    expect(request).toHaveBeenCalledWith('start-location', { interval: 5000, time: 30000 })
    expect(geo.watchPosition).not.toHaveBeenCalled()
    await expect(started).resolves.toMatchObject({ errcode: 0 })
  })

  it('picks the debug dot in dev when no bridge exists', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    stubLocation('', '#/devices/1/location')
    vi.stubEnv('DEV', true)

    const source = createPageLocationSource(center)!
    await expect(source.start(5000, 30000)).resolves.toMatchObject({ errmsg: 'debug' })
    expect(geo.watchPosition).not.toHaveBeenCalled()
  })

  it('picks the browser geolocation in plain H5', () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    stubLocation('', '#/devices/1/location')
    vi.stubEnv('DEV', false)

    const source = createPageLocationSource(center)!
    void source.start(5000, 30000)
    expect(geo.watchPosition).toHaveBeenCalledOnce()
  })

  it('reports unsupported in plain H5 when the browser has no geolocation', () => {
    vi.stubGlobal('navigator', { userAgent: DESKTOP_UA })
    stubLocation('', '#/devices/1/location')
    vi.stubEnv('DEV', false)

    expect(createPageLocationSource(center)).toBeNull()
  })

  it('forces the browser source on the debug server when the query asks for it', () => {
    const geo = fakeGeolocation()
    vi.mocked(isWebviewDebug).mockReturnValue(true)
    vi.stubGlobal('navigator', { geolocation: geo, userAgent: ANDROID_UA })
    stubLocation('', '#/devices/1/location?location-source=geolocation')

    const source = createPageLocationSource(center)!
    void source.start(5000, 30000)
    expect(geo.watchPosition).toHaveBeenCalledOnce()
  })

  it('ignores the override off the debug server or without the query', async () => {
    const geo = fakeGeolocation()
    stubNavigator(geo)
    stubLocation('', '#/devices/1/location?location-source=geolocation')
    vi.stubEnv('DEV', true)

    const source = createPageLocationSource(center)!
    await expect(source.start(5000, 30000)).resolves.toMatchObject({ errmsg: 'debug' })
    expect(geo.watchPosition).not.toHaveBeenCalled()

    vi.mocked(isWebviewDebug).mockReturnValue(true)
    vi.stubGlobal('navigator', { geolocation: fakeGeolocation(), userAgent: ANDROID_UA })
    stubLocation('', '#/devices/1/location')
    const bridged = createPageLocationSource(center)!
    await expect(bridged.start(5000, 30000)).rejects.toThrow('bridge unavailable')
  })

  it('lets the hash query carry the override over the outer search', async () => {
    const geo = fakeGeolocation()
    vi.mocked(isWebviewDebug).mockReturnValue(true)
    stubNavigator(geo)
    vi.stubEnv('DEV', false)

    stubLocation('?location-source=bridge', '#/devices/1/location?location-source=geolocation')
    const source = createPageLocationSource(center)!
    void source.start(5000, 30000)
    expect(geo.watchPosition).toHaveBeenCalledOnce()

    geo.watchPosition.mockClear()
    stubLocation('?location-source=geolocation', '#/devices/1/location?location-source=bridge')
    const notOverridden = createPageLocationSource(center)!
    await expect(notOverridden.start(5000, 30000)).resolves.toMatchObject({ errmsg: 'debug' })
    expect(geo.watchPosition).not.toHaveBeenCalled()
  })
})
