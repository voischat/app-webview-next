import { Bridge } from '@vois/webview-bridge'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { nativeLang, nativeTheme } from '~/composables/useNativePreferences'
import {
  createPageParamsExchange,
  createPageParamsStore,
  fetchPageParams,
  PAGE_PARAMS_TIMEOUT_MS,
  type PageParamsBridgeSource,
} from './usePageParams'

afterEach(() => vi.useRealTimers())

function bridgeWithNative(answer: (type: string) => string | undefined): Bridge {
  return Bridge.create((type, _data, onResponse) => {
    const raw = answer(type)
    if (raw !== undefined) onResponse?.(raw)
  })
}

function sourceWith(bridge: Bridge, supported = true): PageParamsBridgeSource {
  return { supported: () => supported, whenReady: async () => bridge }
}

function okAnswer(data: Record<string, string>): string {
  return JSON.stringify({ errcode: 0, errmsg: 'ok', data })
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const settle = async () => {
  await flush()
  await flush()
  await flush()
}

function deferredBridge() {
  const sent = vi.fn()
  const answers: Array<(raw: string) => void> = []
  const bridge = Bridge.create((type, data, onResponse) => {
    sent(type, data)
    if (onResponse) answers.push(onResponse)
  })
  return { bridge, sent, answers }
}

describe('fetchPageParams', () => {
  it('accepts a native response after the former three-second deadline', async () => {
    vi.useFakeTimers()
    const bridge = Bridge.create((_type, _data, onResponse) => {
      setTimeout(() => onResponse?.(okAnswer({ 'login-id': '441' })), 4000)
    })
    const reading = fetchPageParams(sourceWith(bridge), '/settings/friends', ['login-id'])
    await vi.advanceTimersByTimeAsync(4000)
    await expect(reading).resolves.toEqual({ 'login-id': '441' })
  })

  it('still times out when a ready native bridge stays silent', async () => {
    vi.useFakeTimers()
    const reading = fetchPageParams(sourceWith(Bridge.create(() => {})), '/settings/friends')
    const failure = expect(reading).rejects.toMatchObject({ reason: 'timeout' })
    await vi.advanceTimersByTimeAsync(PAGE_PARAMS_TIMEOUT_MS)
    await failure
  })
  it('asks for the named fields and returns native defaults including the token', async () => {
    const sent = vi.fn()
    const bridge = Bridge.create((type, data, onResponse) => {
      sent(type, data)
      onResponse?.(
        JSON.stringify({
          errcode: 0,
          errmsg: 'ok',
          data: { 'access-token': 'tok', 'login-id': '441', lang: 'zh-CN' },
        }),
      )
    })

    await expect(fetchPageParams(sourceWith(bridge), '/shared/qrcode/x')).resolves.toEqual({
      'access-token': 'tok',
      'login-id': '441',
      lang: 'zh-CN',
    })
    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/shared/qrcode/x',
      params: [],
    })
  })

  it('checks support at fetch time, so a late debug bridge still counts', async () => {
    let supported = false
    const sent = vi.fn()
    const bridge = Bridge.create((type, _data, onResponse) => {
      sent(type)
      onResponse?.(okAnswer({ lang: 'zh-CN' }))
    })
    const source: PageParamsBridgeSource = {
      supported: () => supported,
      whenReady: async () => bridge,
    }

    await expect(fetchPageParams(source, '/a')).resolves.toEqual({})
    expect(sent).not.toHaveBeenCalled()

    supported = true
    await expect(fetchPageParams(source, '/a')).resolves.toEqual({ lang: 'zh-CN' })
    expect(sent).toHaveBeenCalledOnce()
  })

  it('rejects with unavailable when the app never handed over a bridge', async () => {
    await expect(
      fetchPageParams({ supported: () => true, whenReady: async () => undefined }, '/a'),
    ).rejects.toMatchObject({ reason: 'unavailable' })
  })

  it('rejects with timeout when native never answers', async () => {
    const never = new Promise<Bridge>(() => {})
    const source: PageParamsBridgeSource = { supported: () => true, whenReady: () => never }
    await expect(fetchPageParams(source, '/a', [], 1)).rejects.toMatchObject({ reason: 'timeout' })
  })

  it('rejects with invalid when the answer is not a usable object', async () => {
    const garbage = sourceWith(bridgeWithNative(() => 'not json'))
    await expect(fetchPageParams(garbage, '/a')).rejects.toMatchObject({ reason: 'invalid' })

    const array = sourceWith(bridgeWithNative(() => '[]'))
    await expect(fetchPageParams(array, '/a')).rejects.toMatchObject({ reason: 'invalid' })
  })

  it('rejects with native and the code when native answers with an error', async () => {
    const failing = sourceWith(
      bridgeWithNative(() => JSON.stringify({ errcode: 31, errmsg: 'auth expired' })),
    )
    await expect(fetchPageParams(failing, '/a')).rejects.toMatchObject({
      reason: 'native',
      nativeCode: 31,
    })
  })

  it('stringifies scalar values and drops nested ones', async () => {
    const mixed = sourceWith(
      bridgeWithNative(() =>
        JSON.stringify({
          errcode: 0,
          errmsg: 'ok',
          data: { 'device-type': 3, 'pay-method': true, nested: { a: 1 } },
        }),
      ),
    )

    await expect(fetchPageParams(mixed, '/a')).resolves.toEqual({
      'device-type': '3',
      'pay-method': 'true',
    })
  })
})

describe('createPageParamsStore', () => {
  it('loads the new page without waiting for the previous page to answer', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))
    store.observe('/a', ['login-id'])
    await flush()
    store.observe('/b', ['login-id'])
    await flush()
    expect(sent).toHaveBeenCalledTimes(2)
    answers[1]?.(okAnswer({ 'login-id': '456' }))
    await flush()
    expect(store.status.value).toBe('ready')
    expect(store.params.value['login-id']).toBe('456')
    answers[0]?.(okAnswer({ 'login-id': '441' }))
    await flush()
    expect(store.params.value['login-id']).toBe('456')
    expect(store.status.value).toBe('ready')
  })
  it('shares an in-flight read when another consumer asks for the same fields', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))
    store.observe('/settings/friends', ['login-id'])
    await flush()
    store.observe('/settings/friends', ['login-id'])
    answers[0]?.(okAnswer({ 'login-id': '441' }))
    await flush()
    expect(sent).toHaveBeenCalledOnce()
    expect(store.status.value).toBe('ready')
  })

  it('keeps a successful read when a later consumer needs no new fields', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))
    store.observe('/settings/friends', ['login-id'])
    await flush()
    answers[0]?.(okAnswer({ 'login-id': '441' }))
    await flush()
    store.observe('/settings/friends')
    await flush()
    expect(sent).toHaveBeenCalledOnce()
    expect(store.status.value).toBe('ready')
    expect(store.params.value['login-id']).toBe('441')
  })
  it('reads the page and asks for its names plus the shell names', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    await flush()
    answers[0]?.(okAnswer({ uuid: 'x' }))
    await flush()

    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/a',
      params: ['theme', 'lang', 'uuid'],
    })
    expect(store.params.value).toEqual({ uuid: 'x' })
    expect(store.status.value).toBe('ready')
    expect(store.error.value).toBeNull()
  })

  it('batches same-tick observes into one request with the union of names', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    store.observe('/a', ['name'])
    await flush()

    expect(sent).toHaveBeenCalledOnce()
    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/a',
      params: ['theme', 'lang', 'uuid', 'name'],
    })
    answers[0]?.(okAnswer({ uuid: 'x', name: 'n' }))
    await flush()
    expect(store.params.value).toEqual({ uuid: 'x', name: 'n' })
  })

  it('reruns once with the union when names arrive mid-flight', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    await flush()
    store.observe('/a', ['name'])
    answers[0]?.(okAnswer({ uuid: 'x' }))
    await flush()

    expect(sent).toHaveBeenCalledTimes(2)
    expect(sent).toHaveBeenLastCalledWith('get-page-params', {
      page: '/a',
      params: ['theme', 'lang', 'uuid', 'name'],
    })
    answers[1]?.(okAnswer({ uuid: 'x', name: 'n' }))
    await flush()

    expect(sent).toHaveBeenCalledTimes(2)
    expect(store.params.value).toEqual({ uuid: 'x', name: 'n' })
  })

  it('retires a pending read when reload starts a new generation', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    await flush()

    const reloading = store.reload()
    answers[0]?.(okAnswer({ uuid: 'stale' }))
    await flush()

    expect(store.params.value).toEqual({})
    expect(sent).toHaveBeenCalledTimes(2)

    answers[1]?.(okAnswer({ uuid: 'fresh' }))
    await reloading

    expect(store.params.value).toEqual({ uuid: 'fresh' })
    expect(store.status.value).toBe('ready')
  })

  it('clears the old page and drops its late answer', async () => {
    const { bridge, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    await flush()
    store.observe('/b', ['uuid'])
    await flush()

    expect(store.params.value).toEqual({})
    expect(store.status.value).toBe('pending')

    answers[0]?.(okAnswer({ uuid: 'from-a' }))
    await flush()
    expect(store.params.value).toEqual({})
    expect(store.status.value).toBe('pending')

    answers[1]?.(okAnswer({ uuid: 'from-b' }))
    await flush()
    expect(store.params.value).toEqual({ uuid: 'from-b' })
    expect(store.status.value).toBe('ready')
  })

  it('reports a failed reload and keeps the values it already had', async () => {
    const { bridge, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a', ['uuid'])
    await flush()
    answers[0]?.(okAnswer({ uuid: 'x' }))
    await flush()

    const reloading = store.reload()
    await flush()
    answers[1]?.(JSON.stringify({ errcode: 31, errmsg: 'auth expired' }))
    await reloading

    expect(store.status.value).toBe('error')
    expect(store.error.value?.reason).toBe('native')
    expect(store.error.value?.nativeCode).toBe(31)
    expect(store.params.value).toEqual({ uuid: 'x' })
  })

  it('does nothing before any observe', async () => {
    const { bridge, sent } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    await expect(store.reload()).resolves.toBeUndefined()
    expect(sent).not.toHaveBeenCalled()
  })

  it('feeds native theme and language to the app shell', async () => {
    nativeTheme.value = null
    nativeLang.value = null
    const { bridge, answers } = deferredBridge()
    const store = createPageParamsStore(sourceWith(bridge))

    store.observe('/a')
    await flush()
    answers[0]?.(okAnswer({ theme: 'dark', lang: 'zh-CN' }))
    await flush()

    expect(nativeTheme.value).toBe('dark')
    expect(nativeLang.value).toBe('zh-CN')
  })
})

describe('createPageParamsExchange', () => {
  it('sends one request for N consumers and fans the reply out to all of them', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['uuid'])
    const second = exchange.fetchPageParams('/a', ['access-token'])
    await settle()

    expect(sent).toHaveBeenCalledOnce()
    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/a',
      params: ['uuid', 'access-token'],
    })

    answers[0]?.(okAnswer({ uuid: 'x', 'access-token': 'tok' }))
    await settle()
    await expect(first).resolves.toEqual({ uuid: 'x', 'access-token': 'tok' })
    await expect(second).resolves.toEqual({ uuid: 'x', 'access-token': 'tok' })
  })

  it('merges a consumer that registers before the payload freezes into the send', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['uuid'])
    await flush()
    const second = exchange.fetchPageParams('/a', ['access-token'])
    await settle()

    expect(sent).toHaveBeenCalledOnce()
    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/a',
      params: ['uuid', 'access-token'],
    })

    answers[0]?.(okAnswer({ uuid: 'x', 'access-token': 'tok' }))
    await settle()
    await expect(first).resolves.toMatchObject({ uuid: 'x' })
    await expect(second).resolves.toMatchObject({ 'access-token': 'tok' })
  })

  it('re-asks with the merged union when a name registers after the send', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['uuid'])
    await settle()
    const second = exchange.fetchPageParams('/a', ['access-token'])
    answers[0]?.(okAnswer({ uuid: 'x' }))
    await settle()
    await expect(first).resolves.toMatchObject({ uuid: 'x' })

    expect(sent).toHaveBeenCalledTimes(2)
    expect(sent).toHaveBeenLastCalledWith('get-page-params', {
      page: '/a',
      params: ['uuid', 'access-token'],
    })

    answers[1]?.(okAnswer({ uuid: 'x', 'access-token': 'tok' }))
    await settle()
    await expect(second).resolves.toMatchObject({ 'access-token': 'tok' })
  })

  it('serves a later consumer from the settled read without a new send', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['access-token'])
    await settle()
    answers[0]?.(okAnswer({ 'access-token': 'tok' }))
    await expect(first).resolves.toEqual({ 'access-token': 'tok' })

    await expect(exchange.fetchPageParams('/a', ['access-token'])).resolves.toEqual({
      'access-token': 'tok',
    })
    expect(sent).toHaveBeenCalledOnce()
  })

  it('re-requests native when the caller marks the read fresh', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['access-token'])
    await settle()
    answers[0]?.(okAnswer({ 'access-token': 'tok' }))
    await expect(first).resolves.toMatchObject({ 'access-token': 'tok' })

    const second = exchange.fetchPageParams('/a', ['access-token'], { fresh: true })
    await settle()
    expect(sent).toHaveBeenCalledTimes(2)
    answers[1]?.(okAnswer({ 'access-token': 'tok2' }))
    await settle()
    await expect(second).resolves.toEqual({ 'access-token': 'tok2' })
  })

  it('fans a failed reply out to every waiter and re-sends for the next ask', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))

    const first = exchange.fetchPageParams('/a', ['uuid'])
    const second = exchange.fetchPageParams('/a', ['access-token'])
    await settle()
    const firstRejection = expect(first).rejects.toMatchObject({ reason: 'native', nativeCode: 31 })
    const secondRejection = expect(second).rejects.toMatchObject({
      reason: 'native',
      nativeCode: 31,
    })
    answers[0]?.(JSON.stringify({ errcode: 31, errmsg: 'auth expired' }))
    await settle()
    await firstRejection
    await secondRejection

    const third = exchange.fetchPageParams('/a', ['uuid'])
    await settle()
    expect(sent).toHaveBeenCalledTimes(2)
    answers[1]?.(okAnswer({ uuid: 'x' }))
    await settle()
    await expect(third).resolves.toEqual({ uuid: 'x' })
  })

  it('rejects with timeout when native never answers', async () => {
    vi.useFakeTimers()
    const { bridge } = deferredBridge()
    const exchange = createPageParamsExchange(sourceWith(bridge))
    const reading = exchange.fetchPageParams('/a', ['uuid'], { timeoutMs: 100 })
    const rejection = expect(reading).rejects.toMatchObject({ reason: 'timeout' })

    await vi.advanceTimersByTimeAsync(100)
    await rejection
  })
})

describe('store over the shared exchange', () => {
  it('rides one send with the token reader and hides the credential from pages', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const source = sourceWith(bridge)
    const exchange = createPageParamsExchange(source)
    const store = createPageParamsStore(source, exchange)

    store.observe('/a')
    const tokenRead = exchange.fetchPageParams('/a', ['access-token'])
    await settle()

    expect(sent).toHaveBeenCalledOnce()
    const [, payload] = sent.mock.calls[0]
    expect(payload).toMatchObject({ page: '/a' })
    expect(new Set(payload.params)).toEqual(new Set(['access-token', 'lang', 'theme']))

    answers[0]?.(okAnswer({ theme: 'dark', lang: 'zh-CN', 'access-token': 'tok' }))
    await settle()
    await expect(tokenRead).resolves.toMatchObject({ 'access-token': 'tok' })
    expect(store.status.value).toBe('ready')
    expect(store.params.value).toEqual({ theme: 'dark', lang: 'zh-CN' })
  })

  it('re-requests native when a page is revisited', async () => {
    const { bridge, sent, answers } = deferredBridge()
    const source = sourceWith(bridge)
    const exchange = createPageParamsExchange(source)
    const store = createPageParamsStore(source, exchange)

    store.observe('/a')
    await settle()
    answers[0]?.(okAnswer({ uuid: 'a1' }))

    store.observe('/b')
    await settle()
    answers[1]?.(okAnswer({ uuid: 'b1' }))

    store.observe('/a')
    await settle()

    expect(sent).toHaveBeenCalledTimes(3)
    expect(sent).toHaveBeenLastCalledWith('get-page-params', {
      page: '/a',
      params: ['theme', 'lang'],
    })
    answers[2]?.(okAnswer({ uuid: 'a2' }))
    await settle()
    expect(store.params.value).toEqual({ uuid: 'a2' })
  })
})
