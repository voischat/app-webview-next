import { useQueryCache } from '@pinia/colada'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { createSosRenewOrder } from '~/api/device'
import { usePageParams } from '~/composables/usePageParams'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'

export function useSosRechargePayment(deviceId: MaybeRefOrGetter<number | null>) {
  const queryCache = useQueryCache()
  const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])
  const payParams = computed(() => renewPayParams(params.value))

  const payment = useWechatRenewPayment({
    wxpayAppId: () => payParams.value.wxpayAppId,
    onPaid: async () => {
      await queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] })
    },
  })

  const payState = payment.state
  const paymentBusy = computed(
    () => payState.value.kind === 'creating' || payState.value.kind === 'paying',
  )

  async function startRecharge(): Promise<void> {
    const id = toValue(deviceId)
    if (paymentBusy.value || id == null) return
    await payment.start(() =>
      createSosRenewOrder({ userId: id, payMethod: 'wechat', pkgName: payParams.value.pkgName }),
    )
  }

  return { payment, payState, paymentBusy, startRecharge }
}
