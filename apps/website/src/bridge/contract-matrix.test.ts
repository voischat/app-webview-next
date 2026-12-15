import { Bridge } from '@vois/webview-bridge'
import type { WechatPrepay } from '@vois/webview-bridge'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import {
  createPageParamsExchange,
  fetchPageParams,
  PageParamsError,
  type PageParams,
  type PageParamsBridgeSource,
  type PageParamsErrorReason,
  type PageParamsExchange,
} from '~/composables/usePageParams'
import { createAppBridge } from './client'
import { createNativeClipboard, type ClipboardBridge } from './clipboard-bridge'
import { createWechatPay, type WechatPayOutcome } from './payment-bridge'
import type { BridgeErrorCode } from './types'

const TIMEOUT_MS = 100
const CLIPBOARD_TEXT = '861490079048881'
const UNKNOWN_ACTION = JSON.stringify({ success: false, message: 'Unknown action' })

const PREPAY: WechatPrepay = {
  partnerid: '1900000109',
  prepayid: 'wx201410272009395522657a690389285100',
  noncestr: '5K8264ILTKCH16CQ2502SI8ZNMTM67VS',
  timestamp: 1414563803,
  sign: 'C380BEC2BFD727A4B6845133519F3AD6',
}

function answeringBridge(raw: string): Bridge {
  return Bridge.create((_type, _data, onResponse) => onResponse?.(raw))
}

function throwingBridge(): Bridge {
  return Bridge.create(() => {
    throw new Error('bridge tore down')
  })
}

function deferredBridge() {
  const replies: Array<(raw: string) => void> = []
  const bridge = Bridge.create((_type, _data, onResponse) => {
    if (onResponse) replies.push(onResponse)
  })
  return { bridge, replies }
}

function okEnvelope(data: PageParams): string {
  return JSON.stringify({ errcode: 0, errmsg: 'ok', data })
}

function tokenEnvelope(token: string): string {
  return JSON.stringify({ errcode: 0, errmsg: 'ok', data: { 'access-token': token } })
}

function pageParamsSource(bridge: Bridge): PageParamsBridgeSource {
  return { supported: () => true, whenReady: async () => bridge }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function appBridgeSource(bridge: Bridge) {
  return { supported: () => true, whenReady: async () => bridge, getPage: () => '/qa' }
}

interface PageParamsCase {
  replyKind: string
  outcome: string
  reply: string
  expected: { values: PageParams } | { reason: PageParamsErrorReason; nativeCode?: number }
}

const PAGE_PARAMS_CASES: PageParamsCase[] = [
  {
    replyKind: 'success',
    outcome: 'values',
    reply: okEnvelope({ 'login-id': '441' }),
    expected: { values: { 'login-id': '441' } },
  },
  {
    replyKind: 'native error',
    outcome: 'native 31',
    reply: JSON.stringify({ errcode: 31, errmsg: 'auth expired' }),
    expected: { reason: 'native', nativeCode: 31 },
  },
  {
    replyKind: 'unknown action',
    outcome: 'invalid',
    reply: UNKNOWN_ACTION,
    expected: { reason: 'invalid' },
  },
  {
    replyKind: 'invalid JSON',
    outcome: 'invalid',
    reply: 'not json',
    expected: { reason: 'invalid' },
  },
]

interface AccessTokenCase {
  replyKind: string
  outcome: string
  reply: string
  expected: { token: string } | { code: BridgeErrorCode; nativeCode?: number }
}

const ACCESS_TOKEN_CASES: AccessTokenCase[] = [
  {
    replyKind: 'success',
    outcome: 'token',
    reply: tokenEnvelope('native-token'),
    expected: { token: 'native-token' },
  },
  {
    replyKind: 'native error',
    outcome: 'NATIVE_ERROR',
    reply: JSON.stringify({ errcode: 31, errmsg: 'auth expired' }),
    expected: { code: 'NATIVE_ERROR', nativeCode: 31 },
  },
  {
    replyKind: 'unknown action',
    outcome: 'BRIDGE_INVALID_RESPONSE',
    reply: UNKNOWN_ACTION,
    expected: { code: 'BRIDGE_INVALID_RESPONSE' },
  },
  {
    replyKind: 'invalid JSON',
    outcome: 'BRIDGE_INVALID_RESPONSE',
    reply: 'not json',
    expected: { code: 'BRIDGE_INVALID_RESPONSE' },
  },
]

interface ClipboardCase {
  replyKind: string
  outcome: string
  bridge: Bridge
  expected: boolean
}

const CLIPBOARD_CASES: ClipboardCase[] = [
  {
    replyKind: 'success',
    outcome: 'true',
    bridge: answeringBridge(JSON.stringify({ errcode: 0, errmsg: '' })),
    expected: true,
  },
  {
    replyKind: 'native error',
    outcome: 'false',
    bridge: answeringBridge(JSON.stringify({ errcode: -1, errmsg: 'write failed' })),
    expected: false,
  },
  {
    replyKind: 'unknown action',
    outcome: 'false',
    bridge: answeringBridge(UNKNOWN_ACTION),
    expected: false,
  },
  {
    replyKind: 'invalid JSON',
    outcome: 'false',
    bridge: answeringBridge('not json'),
    expected: false,
  },
  {
    replyKind: 'rejected request',
    outcome: 'false',
    bridge: throwingBridge(),
    expected: false,
  },
]

interface PaymentCase {
  replyKind: string
  outcome: string
  bridge: Bridge
  expected: { kind: WechatPayOutcome['kind']; code?: number }
}

const PAYMENT_CASES: PaymentCase[] = [
  {
    replyKind: 'success',
    outcome: 'paid',
    bridge: answeringBridge(JSON.stringify({ errcode: 0, errmsg: 'ok', data: { wxpaycode: 0 } })),
    expected: { kind: 'paid' },
  },
  {
    replyKind: 'success without wxpaycode',
    outcome: 'failed',
    bridge: answeringBridge(JSON.stringify({ errcode: 0, errmsg: 'ok', data: {} })),
    expected: { kind: 'failed' },
  },
  {
    replyKind: 'wechat rejection',
    outcome: 'failed -2',
    bridge: answeringBridge(JSON.stringify({ errcode: 0, errmsg: 'ok', data: { wxpaycode: -2 } })),
    expected: { kind: 'failed', code: -2 },
  },
  {
    replyKind: 'native error',
    outcome: 'failed 31',
    bridge: answeringBridge(JSON.stringify({ errcode: 31, errmsg: 'payment denied' })),
    expected: { kind: 'failed', code: 31 },
  },
  {
    replyKind: 'unknown action',
    outcome: 'unsupported',
    bridge: answeringBridge(UNKNOWN_ACTION),
    expected: { kind: 'unsupported' },
  },
  {
    replyKind: 'invalid JSON',
    outcome: 'failed',
    bridge: answeringBridge('not json'),
    expected: { kind: 'failed' },
  },
  {
    replyKind: 'rejected request',
    outcome: 'failed',
    bridge: throwingBridge(),
    expected: { kind: 'failed' },
  },
]

afterEach(() => vi.useRealTimers())

describe('get-page-params', () => {
  it.each(PAGE_PARAMS_CASES)('get-page-params / $replyKind -> $outcome', async (row) => {
    const reading = fetchPageParams(
      pageParamsSource(answeringBridge(row.reply)),
      '/qa',
      ['login-id'],
      TIMEOUT_MS,
    )

    if ('values' in row.expected) {
      await expect(reading).resolves.toEqual(row.expected.values)
      return
    }
    await expect(reading).rejects.toMatchObject(row.expected)
  })

  it('get-page-params / timeout -> timeout', async () => {
    vi.useFakeTimers()
    const { bridge } = deferredBridge()
    const reading = fetchPageParams(pageParamsSource(bridge), '/qa', ['login-id'], TIMEOUT_MS)
    const rejection = expect(reading).rejects.toMatchObject({ reason: 'timeout' })

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await rejection
  })

  it('get-page-params / late answer after timeout -> stays timed out', async () => {
    vi.useFakeTimers()
    const { bridge, replies } = deferredBridge()
    const reading = fetchPageParams(pageParamsSource(bridge), '/qa', ['login-id'], TIMEOUT_MS)
    const rejection = expect(reading).rejects.toMatchObject({ reason: 'timeout' })

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await rejection

    replies[0]?.(okEnvelope({ 'login-id': '441' }))
    await vi.advanceTimersByTimeAsync(0)
    await expect(reading).rejects.toMatchObject({ reason: 'timeout' })
  })
})

describe('access-token read', () => {
  it.each(ACCESS_TOKEN_CASES)('access-token read / $replyKind -> $outcome', async (row) => {
    const reading = createAppBridge(appBridgeSource(answeringBridge(row.reply)), TIMEOUT_MS)

    if ('token' in row.expected) {
      await expect(reading.getAccessToken()).resolves.toBe(row.expected.token)
      return
    }
    await expect(reading.getAccessToken()).rejects.toMatchObject(row.expected)
  })

  it('access-token read / timeout -> BRIDGE_TIMEOUT', async () => {
    vi.useFakeTimers()
    const { bridge } = deferredBridge()
    const reading = createAppBridge(appBridgeSource(bridge), TIMEOUT_MS).getAccessToken()
    const rejection = expect(reading).rejects.toMatchObject({ code: 'BRIDGE_TIMEOUT' })

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await rejection
  })
})

describe('access-token read via the shared exchange', () => {
  interface CoalescedTokenCase {
    replyKind: string
    outcome: string
    exchange: PageParamsExchange
    expected: { token: string } | { code: BridgeErrorCode; nativeCode?: number }
  }

  function exchangeWith(result: () => Promise<PageParams>): PageParamsExchange {
    return { fetchPageParams: result }
  }

  const COALESCED_TOKEN_CASES: CoalescedTokenCase[] = [
    {
      replyKind: 'success',
      outcome: 'token',
      exchange: exchangeWith(async () => ({ 'access-token': 'shared-token' })),
      expected: { token: 'shared-token' },
    },
    {
      replyKind: 'values without a token',
      outcome: 'AUTH_REQUIRED',
      exchange: exchangeWith(async () => ({ theme: 'dark' })),
      expected: { code: 'AUTH_REQUIRED' },
    },
    {
      replyKind: 'native error',
      outcome: 'NATIVE_ERROR',
      exchange: exchangeWith(async () => {
        throw new PageParamsError('native', 'App 无法提供页面参数，请重试。', 31)
      }),
      expected: { code: 'NATIVE_ERROR', nativeCode: 31 },
    },
    {
      replyKind: 'invalid reply',
      outcome: 'BRIDGE_INVALID_RESPONSE',
      exchange: exchangeWith(async () => {
        throw new PageParamsError('invalid', 'App 返回的页面参数格式不正确。')
      }),
      expected: { code: 'BRIDGE_INVALID_RESPONSE' },
    },
    {
      replyKind: 'timeout',
      outcome: 'BRIDGE_TIMEOUT',
      exchange: exchangeWith(async () => {
        throw new PageParamsError('timeout', '获取页面参数超时，请重试。')
      }),
      expected: { code: 'BRIDGE_TIMEOUT' },
    },
    {
      replyKind: 'missing bridge',
      outcome: 'BRIDGE_UNAVAILABLE',
      exchange: exchangeWith(async () => {
        throw new PageParamsError('unavailable', '请在 App 中打开本页面。')
      }),
      expected: { code: 'BRIDGE_UNAVAILABLE' },
    },
  ]

  it.each(COALESCED_TOKEN_CASES)(
    'coalesced access-token read / $replyKind -> $outcome',
    async (row) => {
      const reading = createAppBridge(appBridgeSource(answeringBridge('')), TIMEOUT_MS, {
        pageParams: row.exchange,
      })

      if ('token' in row.expected) {
        await expect(reading.getAccessToken()).resolves.toBe(row.expected.token)
        return
      }
      await expect(reading.getAccessToken()).rejects.toMatchObject(row.expected)
    },
  )

  it('coalesced boot handshake / token + shell consumers -> one send', async () => {
    const sent = vi.fn()
    const replies: Array<(raw: string) => void> = []
    const bridge = Bridge.create((type, data, onResponse) => {
      sent(type, data)
      if (onResponse) replies.push(onResponse)
    })
    const exchange = createPageParamsExchange(pageParamsSource(bridge))
    const app = createAppBridge(
      { supported: () => true, whenReady: async () => bridge, getPage: () => '/qa' },
      TIMEOUT_MS,
      { pageParams: exchange },
    )

    const token = app.getAccessToken()
    const shell = exchange.fetchPageParams('/qa', ['theme'])
    await flush()
    await flush()
    expect(sent).toHaveBeenCalledOnce()
    expect(sent).toHaveBeenCalledWith('get-page-params', {
      page: '/qa',
      params: ['access-token', 'theme'],
    })

    replies[0]?.(okEnvelope({ 'access-token': 'shared-token', theme: 'dark' }))
    await flush()
    await expect(token).resolves.toBe('shared-token')
    await expect(shell).resolves.toEqual({ 'access-token': 'shared-token', theme: 'dark' })
  })
})

describe('write-clipboard', () => {
  it.each(CLIPBOARD_CASES)('write-clipboard / $replyKind -> $outcome', async (row) => {
    const write = createNativeClipboard(
      { supported: () => true, whenReady: async () => row.bridge },
      TIMEOUT_MS,
    )

    await expect(write(CLIPBOARD_TEXT)).resolves.toBe(row.expected)
  })

  it('write-clipboard / timeout -> false', async () => {
    vi.useFakeTimers()
    const write = createNativeClipboard(
      {
        supported: () => true,
        whenReady: () => new Promise<ClipboardBridge | undefined>(() => {}),
      },
      TIMEOUT_MS,
    )
    const writing = write(CLIPBOARD_TEXT)

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await expect(writing).resolves.toBe(false)
  })
})

describe('wechat-app-prepay', () => {
  it.each(PAYMENT_CASES)('wechat-app-prepay / $replyKind -> $outcome', async (row) => {
    const pay = createWechatPay({ whenReady: async () => row.bridge }, TIMEOUT_MS)

    await expect(pay(PREPAY)).resolves.toMatchObject(row.expected)
  })

  it('wechat-app-prepay / timeout -> timedOut', async () => {
    vi.useFakeTimers()
    const { bridge } = deferredBridge()
    const pay = createWechatPay({ whenReady: async () => bridge }, TIMEOUT_MS)
    const paying = pay(PREPAY)

    await vi.advanceTimersByTimeAsync(TIMEOUT_MS)
    await expect(paying).resolves.toMatchObject({ kind: 'timedOut' })
  })

  it('wechat-app-prepay / missing bridge -> unsupported', async () => {
    const pay = createWechatPay({ whenReady: async () => undefined }, TIMEOUT_MS)

    await expect(pay(PREPAY)).resolves.toMatchObject({ kind: 'unsupported' })
  })
})
