<script setup lang="ts">
import { useQuery, useQueryCache } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import QuotaMeter from '~/components/emergency-recharge/f/quota-meter.vue'
import SosPayModals from '~/components/emergency-recharge/f/sos-pay-modals.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageParams } from '~/composables/usePageParams'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { createSosRenewOrder, getEmergencyContacts } from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])
const payParams = computed(() => renewPayParams(params.value))
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state: quotaState, refetch: reloadQuota } = useQuery({
  key: () => ['device-management', 'emergency-contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getEmergencyContacts(deviceId.value)
  },
})

const payment = useWechatRenewPayment({
  wxpayAppId: () => payParams.value.wxpayAppId,
  onPaid: () => queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] }),
})

const payState = payment.state
const sosRemaining = computed(() => quotaState.value.data?.quota.sosRemaining ?? 0)
const busy = computed(() => payState.value.kind === 'creating' || payState.value.kind === 'paying')

async function startRecharge(): Promise<void> {
  const id = deviceId.value
  if (busy.value || id == null) return
  await payment.start(() =>
    createSosRenewOrder({ userId: id, payMethod: 'wechat', pkgName: payParams.value.pkgName }),
  )
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeF.page.title')" />

    <main class="p-4">
      <QueryState :status="quotaState.status" :error="quotaState.error" @retry="reloadQuota()">
        <template v-if="quotaState.data">
          <section class="card">
            <h2 class="sr-only">{{ t('emergencyRechargeF.meter.title') }}</h2>
            <QuotaMeter :remaining="sosRemaining" />
          </section>

          <button
            type="button"
            class="btn-primary mt-3"
            :disabled="busy"
            :aria-busy="payState.kind === 'creating'"
            @click="startRecharge"
          >
            <span
              v-if="payState.kind === 'creating'"
              class="mr-2 h-4 w-4 inline-block i-ph-spinner animate-spin"
              aria-hidden="true"
            />
            {{ t('emergencyRechargeF.page.cta') }}
          </button>
        </template>
      </QueryState>
    </main>

    <SosPayModals :payment="payment" />
  </div>
</template>
