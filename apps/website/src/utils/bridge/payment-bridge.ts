import type { WechatPayRes, WechatPrepay } from '@vois/webview-bridge'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { i18n } from '~/i18n'

export type WechatPayOutcome =
  | { kind: 'paid'; response: WechatPayRes }
  | { kind: 'unsupported'; message: string }
  | { kind: 'timedOut'; message: string }
  | { kind: 'failed'; message: string; code?: number }

const WECHAT_PAY_TIMEOUT_MS = 120_000

interface PaymentBridge {
  request: (type: 'wechat-app-prepay', data: WechatPrepay) => Promise<WechatPayRes>
}

export interface PaymentBridgeSource {
  whenReady: () => Promise<PaymentBridge | undefined>
}

interface WechatPayBridgeResponse {
  errcode?: number
  errmsg?: string
  success?: boolean
  message?: string
  data?: { wxpaycode?: number }
}

function classifyWechatPay(response: WechatPayRes): WechatPayOutcome {
  const answer: WechatPayBridgeResponse = response
  const message = answer.errmsg ?? answer.message ?? ''
  if (answer.errcode === undefined) {
    return { kind: 'unsupported', message: i18n.global.t('device.payUnsupported') }
  }
  if (answer.errcode !== 0) {
    return {
      kind: 'failed',
      message: message || i18n.global.t('device.payFailedHint'),
      code: answer.errcode,
    }
  }
  const wxpaycode = answer.data?.wxpaycode
  if (wxpaycode !== 0) {
    return wxpaycode === undefined
      ? { kind: 'failed', message: i18n.global.t('device.payFailedHint') }
      : { kind: 'failed', message: i18n.global.t('device.payFailedHint'), code: wxpaycode }
  }
  return { kind: 'paid', response }
}

async function payThroughBridge(
  source: PaymentBridgeSource,
  prepay: WechatPrepay,
): Promise<WechatPayOutcome> {
  let native: PaymentBridge | undefined
  try {
    native = await source.whenReady()
  } catch (error) {
    return {
      kind: 'failed',
      message:
        error instanceof Error && error.message
          ? error.message
          : i18n.global.t('device.payFailedHint'),
    }
  }
  if (!native) return { kind: 'unsupported', message: i18n.global.t('device.payUnsupported') }

  try {
    return classifyWechatPay(await native.request('wechat-app-prepay', prepay))
  } catch (error) {
    return {
      kind: 'failed',
      message:
        error instanceof Error && error.message
          ? error.message
          : i18n.global.t('device.payFailedHint'),
    }
  }
}

async function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export function createWechatPay(
  source: PaymentBridgeSource,
  timeoutMs: number = WECHAT_PAY_TIMEOUT_MS,
): (prepay: WechatPrepay) => Promise<WechatPayOutcome> {
  return async (prepay) => {
    const outcome = await withDeadline(payThroughBridge(source, prepay), timeoutMs)
    return outcome ?? { kind: 'timedOut', message: i18n.global.t('device.payResultUnknown') }
  }
}

export const requestWechatPay = createWechatPay({ whenReady: whenWebviewBridge })
