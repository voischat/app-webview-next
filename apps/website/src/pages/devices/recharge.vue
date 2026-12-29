<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { usePageParams } from '~/composables/usePageParams'
import { renewPayParams, useWechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { formatAmount } from '~/utils/format'
import { createRenewOrder, getRenewSimCards, type RenewSimCard } from '~/api/device'

const { t, locale } = useI18n({ useScope: 'global' })
const { params } = usePageParams(['pay-method', 'pkg-name', 'wxpay-appid'])

const payParams = computed(() => renewPayParams(params.value))

const { state, refetch: reload } = useQuery({
  key: ['device-management', 'renew-sim-cards'],
  query: getRenewSimCards,
})

const payment = useWechatRenewPayment({
  wxpayAppId: () => payParams.value.wxpayAppId,
  onPaid: () => reload(),
})

const payState = payment.state
const payingHidden = shallowRef(false)
const creatingIccid = shallowRef<string | null>(null)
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

async function startRenew(card: RenewSimCard): Promise<void> {
  if (busy.value) return
  payingHidden.value = false
  creatingIccid.value = card.iccid
  try {
    await payment.start(() =>
      createRenewOrder({
        iccid: card.iccid,
        payMethod: 'wechat',
        pkgName: payParams.value.pkgName,
      }),
    )
  } finally {
    creatingIccid.value = null
  }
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
    <PageHeader :title="t('device.rechargeDevices')" />

    <main class="p-4">
      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.length === 0"
        :empty-text="t('device.emptyRechargeDevices')"
        @retry="reload()"
      >
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <ul class="space-y-3" aria-hidden="true">
              <li v-for="n in 3" :key="n" class="rounded-standard bg-surface-elevated p-4">
                <span class="flex h-6 items-center">
                  <span class="h-5 w-1/2 rounded-small bg-surface-muted" />
                </span>
                <span class="mt-2 flex h-6 items-center justify-between">
                  <span class="h-4 w-1/4 rounded-small bg-surface-muted" />
                  <span class="h-4 w-2/5 rounded-small bg-surface-muted" />
                </span>
                <span
                  v-for="row in 4"
                  :key="row"
                  class="mt-1 flex h-6 items-center justify-between"
                >
                  <span class="h-4 w-1/4 rounded-small bg-surface-muted" />
                  <span class="h-4 w-2/5 rounded-small bg-surface-muted" />
                </span>
              </li>
            </ul>
          </div>
        </template>
        <ul class="space-y-3">
          <li v-for="card in state.data" :key="card.iccid">
            <button
              type="button"
              class="block w-full rounded-standard bg-surface-elevated p-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
              :disabled="busy"
              :aria-busy="creatingIccid === card.iccid"
              @click="startRenew(card)"
            >
              <span class="flex items-center">
                <span
                  class="min-w-0 break-words text-title-compact font-medium"
                  :title="card.userNick || t('device.simCard')"
                >
                  {{ card.userNick || t('device.simCard') }}
                </span>
                <span
                  v-if="creatingIccid === card.iccid"
                  class="ml-2 h-4 w-4 flex-none i-ph-spinner animate-spin text-text-secondary"
                  aria-hidden="true"
                />
              </span>
              <span
                v-if="card.product"
                class="mt-2 flex items-start justify-between text-body text-text-secondary"
              >
                <span class="min-w-0 break-words">{{ t('device.model') }}</span>
                <span class="ml-3 min-w-0 break-words text-right" :title="card.product">
                  {{ card.product }}
                </span>
              </span>
              <span
                v-if="card.imei"
                class="mt-1 flex items-start justify-between text-body text-text-secondary"
              >
                <span class="min-w-0 break-words">{{ t('device.deviceNumber') }}</span>
                <span class="ml-3 min-w-0 break-all text-right" :title="card.imei">
                  {{ card.imei }}
                </span>
              </span>
              <span
                v-if="card.userNum"
                class="mt-1 flex items-start justify-between text-body text-text-secondary"
              >
                <span class="min-w-0 break-words">{{ t('device.userNumber') }}</span>
                <span class="ml-3 min-w-0 break-all text-right" :title="card.userNum">
                  {{ card.userNum }}
                </span>
              </span>
              <span class="mt-1 flex items-start justify-between text-body text-text-secondary">
                <span class="min-w-0 break-words">{{ t('device.iccid') }}</span>
                <span class="ml-3 min-w-0 break-all text-right" :title="card.iccid">
                  {{ card.iccid }}
                </span>
              </span>
              <span class="mt-1 flex items-start justify-between text-body text-text-secondary">
                <span class="min-w-0 break-words">{{ t('device.expireAt') }}</span>
                <span class="ml-3 min-w-0 break-all text-right" :title="card.expiryDate">
                  {{ card.expiryDate }}
                </span>
              </span>
              <span class="sr-only">{{ t('device.renewNow') }}</span>
            </button>
          </li>
        </ul>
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
