import { isIOS } from '@vois/webview-bridge'
import { shallowRef, toValue, type MaybeRefOrGetter, type ShallowRef } from 'vue'
import { requestWechatPay } from '~/bridge/payment-bridge'
import { i18n } from '~/i18n'
import {
  confirmWechatPayment,
  createRenewOrder,
  createWechatAppOrder,
  type RenewOrderResult,
} from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'
import type { PageParams } from './usePageParams'

type RenewPaymentState =
  | { kind: 'idle' }
  | { kind: 'creating' }
  | { kind: 'confirming'; order: RenewOrderResult }
  | { kind: 'paying'; order: RenewOrderResult }
  | { kind: 'success'; order: RenewOrderResult; serverConfirmed: boolean }
  | { kind: 'failed'; order: RenewOrderResult | null; message: string; canRetry: boolean }

export interface RenewPayParams {
  pkgName: string
  wxpayAppId: string
}

const DEFAULT_WXPAY_APP_ID = 'wx4cc2b3ab0de3dd13'

export function renewPayParams(params: PageParams): RenewPayParams {
  return {
    pkgName: params['pkg-name'] ?? (isIOS() ? 'com.voistech.wechat' : 'com.voistech.weila'),
    wxpayAppId: params['wxpay-appid'] ?? DEFAULT_WXPAY_APP_ID,
  }
}

export interface UseWechatRenewPaymentOptions {
  payMethod: MaybeRefOrGetter<'wechat'>
  pkgName: MaybeRefOrGetter<string>
  wxpayAppId: MaybeRefOrGetter<string>
  onPaid?: () => void | Promise<void>
}

export interface WechatRenewPayment {
  state: ShallowRef<RenewPaymentState>
  start: (iccid: string) => Promise<void>
  payOrder: (order: RenewOrderResult) => Promise<void>
  retry: () => Promise<void>
  reset: () => void
}

export function useWechatRenewPayment(options: UseWechatRenewPaymentOptions): WechatRenewPayment {
  const state = shallowRef<RenewPaymentState>({ kind: 'idle' })

  function busy(): boolean {
    return state.value.kind === 'creating' || state.value.kind === 'paying'
  }

  async function start(iccid: string): Promise<void> {
    if (busy()) return
    state.value = { kind: 'creating' }
    try {
      const order = await createRenewOrder({
        iccid,
        payMethod: toValue(options.payMethod),
        pkgName: toValue(options.pkgName),
      })
      state.value = { kind: 'confirming', order }
    } catch (error) {
      state.value = {
        kind: 'failed',
        order: null,
        message: userErrorMessage(
          error instanceof Error ? error : null,
          i18n.global.t('error.networkError'),
        ),
        canRetry: false,
      }
    }
  }

  async function payOrder(order: RenewOrderResult): Promise<void> {
    if (busy()) return
    state.value = { kind: 'paying', order }
    try {
      const wechatOrder = await createWechatAppOrder({
        appId: toValue(options.wxpayAppId),
        orderNo: order.orderNo,
        productId: order.productId,
      })
      const outcome = await requestWechatPay(wechatOrder.prepay)
      if (outcome.kind === 'unsupported' || outcome.kind === 'timedOut') {
        state.value = { kind: 'failed', order, message: outcome.message, canRetry: false }
        return
      }
      if (outcome.kind === 'failed') {
        state.value = { kind: 'failed', order, message: outcome.message, canRetry: true }
        return
      }

      let serverConfirmed = true
      try {
        await confirmWechatPayment({ orderNo: wechatOrder.orderNo, tradeNo: wechatOrder.tradeNo })
      } catch {
        serverConfirmed = false
      }
      state.value = { kind: 'success', order, serverConfirmed }
      try {
        await options.onPaid?.()
      } catch {}
    } catch (error) {
      state.value = {
        kind: 'failed',
        order,
        message: userErrorMessage(
          error instanceof Error ? error : null,
          i18n.global.t('error.networkError'),
        ),
        canRetry: true,
      }
    }
  }

  async function retry(): Promise<void> {
    const current = state.value
    if (current.kind !== 'failed' || current.order === null || !current.canRetry) return
    await payOrder(current.order)
  }

  function reset(): void {
    if (busy()) return
    state.value = { kind: 'idle' }
  }

  return { state, start, payOrder, retry, reset }
}
