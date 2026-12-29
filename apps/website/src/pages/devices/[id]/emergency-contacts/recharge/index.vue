<script setup lang="ts">
import { useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import QuotaMeter from '~/components/emergency-recharge/f/quota-meter.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageParams } from '~/composables/usePageParams'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { createSosRenewOrder, getEmergencyContacts } from '~/api/device'
import { formatAmount } from '~/utils/format'

const { t, locale } = useI18n({ useScope: 'global' })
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
const payingHidden = shallowRef(false)
const sosRemaining = computed(() => quotaState.value.data?.quota.sosRemaining ?? 0)
const confirmingOrder = computed(() =>
  payState.value.kind === 'confirming' ? payState.value.order : null,
)
const payingOrder = computed(() => (payState.value.kind === 'paying' ? payState.value.order : null))
const successPayment = computed(() => (payState.value.kind === 'success' ? payState.value : null))
const failedPayment = computed(() => (payState.value.kind === 'failed' ? payState.value : null))
const failedTitle = computed(() =>
  failedPayment.value?.order === null ? t('device.orderFailed') : t('device.payStatusFailed'),
)
const busy = computed(() => payState.value.kind === 'creating' || payState.value.kind === 'paying')

async function startRecharge(): Promise<void> {
  const id = deviceId.value
  if (busy.value || id == null) return
  payingHidden.value = false
  await payment.start(() =>
    createSosRenewOrder({ userId: id, payMethod: 'wechat', pkgName: payParams.value.pkgName }),
  )
}

async function confirmPay(): Promise<void> {
  const order = confirmingOrder.value
  if (!order) return
  payingHidden.value = false
  await payment.payOrder(order)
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

    <BaseModal
      v-if="confirmingOrder"
      :title="t('device.confirmPay')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('device.payNow')"
      @cancel="payment.reset()"
      @confirm="confirmPay"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ confirmingOrder.productName }}</p>
        <p class="mt-1 break-words text-small text-text-secondary">
          {{ confirmingOrder.productDesc }}
        </p>
        <p class="mt-4 text-small text-text-secondary">{{ t('device.payAmount') }}</p>
        <p class="mt-1 text-title font-semibold text-primary">
          {{ formatAmount(confirmingOrder.amount, locale, t('device.notAvailable')) }}
        </p>
      </div>
    </BaseModal>

    <BaseModal
      v-if="payingOrder && !payingHidden"
      :title="t('device.payStatusPaying')"
      @cancel="payingHidden = true"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ payingOrder.productName }}</p>
        <p class="mt-1 text-title font-semibold">
          {{ formatAmount(payingOrder.amount, locale, t('device.notAvailable')) }}
        </p>
      </div>
      <template #footer>
        <div class="space-y-3">
          <p class="text-center text-small text-text-secondary">{{ t('device.payingHint') }}</p>
          <button
            type="button"
            class="modal-action w-full bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payingHidden = true"
          >
            {{ t('modal.close') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <BaseModal v-if="successPayment" :title="t('device.paySuccess')">
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ successPayment.order.productName }}</p>
        <p class="mt-1 text-title font-semibold">
          {{ formatAmount(successPayment.order.amount, locale, t('device.notAvailable')) }}
        </p>
        <p v-if="!successPayment.serverConfirmed" class="mt-3 text-small text-danger">
          {{ t('device.payUnconfirmed') }}
        </p>
      </div>
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payment.reset()"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>

    <BaseModal
      v-if="failedPayment"
      :title="failedTitle"
      :cancel-text="t('modal.close')"
      :confirm-text="failedPayment.canRetry ? t('device.payRetry') : t('modal.ok')"
      @cancel="payment.reset()"
      @confirm="failedPayment.canRetry ? payment.retry() : payment.reset()"
    >
      <p class="break-words text-center text-body [text-wrap:balance]">
        {{ failedPayment.message }}
      </p>
      <template v-if="!failedPayment.canRetry" #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="payment.reset()"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
