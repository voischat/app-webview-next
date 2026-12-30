<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseModal from '~/components/BaseModal.vue'
import type { WechatRenewPayment } from '~/composables/useWechatRenewPayment'
import { formatAmount } from '~/utils/format'

const props = defineProps<{
  payment: WechatRenewPayment
}>()

const { t, locale } = useI18n({ useScope: 'global' })
const payingHidden = shallowRef(false)

const payState = computed(() => props.payment.state.value)
const confirmingOrder = computed(() =>
  payState.value.kind === 'confirming' ? payState.value.order : null,
)
const payingOrder = computed(() => (payState.value.kind === 'paying' ? payState.value.order : null))
const successPayment = computed(() => (payState.value.kind === 'success' ? payState.value : null))
const failedPayment = computed(() => (payState.value.kind === 'failed' ? payState.value : null))
const failedTitle = computed(() =>
  failedPayment.value?.order === null ? t('device.orderFailed') : t('device.payStatusFailed'),
)

async function confirmPay(): Promise<void> {
  const order = confirmingOrder.value
  if (!order) return
  payingHidden.value = false
  await props.payment.payOrder(order)
}
</script>

<template>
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
</template>
