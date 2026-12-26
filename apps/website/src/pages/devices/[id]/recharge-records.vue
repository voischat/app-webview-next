<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import Tag, { type TagTone } from '~/components/Tag.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useListReveal } from '~/composables/useListReveal'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { formatAmount } from '~/utils/format'
import {
  getDeviceDetail,
  getRenewOrderRecords,
  type RenewChargeState,
  type RenewOrderRecord,
  type RenewPaymentKind,
  type RenewPaymentState,
} from '~/api/device'

const { t, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reloadRecords } = useQuery({
  key: ['device-management', 'renew-order-records'],
  query: getRenewOrderRecords,
})

const { state: deviceState, refetch: reloadDevice } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceDetail(deviceId.value)
  },
})

const records = computed<RenewOrderRecord[]>(() => state.value.data ?? [])
const simIccid = computed(() => deviceState.value.data?.simCard?.iccid ?? null)
const filteredRecords = computed(() =>
  deviceState.value.status === 'pending'
    ? []
    : simIccid.value
      ? records.value.filter((record) => record.iccid === simIccid.value)
      : records.value,
)

const { revealing, revealStyle } = useListReveal(() => filteredRecords.value)

const listStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (state.value.status === 'error' || deviceState.value.status === 'error') return 'error'
  if (state.value.status === 'pending' || deviceState.value.status === 'pending') return 'pending'
  return 'success'
})
const listError = computed<Error | null>(() => state.value.error ?? deviceState.value.error ?? null)

function retryList(): void {
  void reloadRecords()
  void reloadDevice()
}

const PAYMENT_KIND_KEYS = {
  unpaid: 'device.orderStatusUnpaid',
  paid: 'device.orderStatusPaid',
  closed: 'device.orderStatusClosed',
  expired: 'device.orderStatusExpired',
  timeout: 'device.orderStatusTimeout',
  error: 'device.orderStatusError',
} satisfies Record<RenewPaymentKind, string>

const PAYMENT_TONES = {
  unpaid: 'warning',
  paid: 'success',
  closed: 'neutral',
  expired: 'neutral',
  timeout: 'danger',
  error: 'danger',
  unknown: 'danger',
} satisfies Record<RenewPaymentState['kind'], TagTone>

const CHARGE_TONES = {
  charged: 'success',
  uncharged: 'warning',
  unknown: 'danger',
} satisfies Record<RenewChargeState['kind'], TagTone>

function paymentStatusText(payment: RenewPaymentState): string {
  return payment.kind === 'unknown'
    ? t('device.orderStatusUnknown', { code: payment.code })
    : t(PAYMENT_KIND_KEYS[payment.kind])
}

function chargeStatusText(charge: RenewChargeState): string {
  switch (charge.kind) {
    case 'charged':
      return t('device.chargeStatusCharged')
    case 'uncharged':
      return t('device.chargeStatusUncharged')
    case 'unknown':
      return t('device.orderStatusUnknown', { code: charge.code })
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.rechargeRecords')" />
    <main class="p-4">
      <QueryState
        :status="listStatus"
        :error="listError"
        :empty="listStatus === 'success' && filteredRecords.length === 0"
        :empty-text="t('device.emptyRechargeRecords')"
        @retry="retryList"
      >
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <ul class="space-y-3" aria-hidden="true">
              <li v-for="n in 3" :key="n" class="card">
                <div class="flex h-6 items-center justify-between">
                  <span class="h-5 w-1/2 rounded-small bg-surface-muted" />
                  <span class="ml-3 h-5 w-16 flex-none rounded-small bg-surface-muted" />
                </div>
                <div class="mt-2 flex h-4 items-center justify-between">
                  <span class="h-3 w-1/4 rounded-small bg-surface-muted" />
                  <span class="h-3 w-1/3 rounded-small bg-surface-muted" />
                </div>
                <div v-for="row in 4" :key="row" class="mt-1 flex h-4 items-center justify-between">
                  <span class="h-3 w-1/4 rounded-small bg-surface-muted" />
                  <span class="h-3 w-1/3 rounded-small bg-surface-muted" />
                </div>
              </li>
            </ul>
          </div>
        </template>
        <ul class="space-y-3" :class="{ 'list-reveal': revealing }">
          <li
            v-for="(record, index) in filteredRecords"
            :key="record.orderNo"
            class="card"
            :style="revealStyle(index)"
          >
            <div class="flex items-start justify-between">
              <span
                class="min-w-0 flex-1 break-words text-body font-medium"
                :title="record.orderDesc || t('device.renewOrderFallback')"
              >
                {{ record.orderDesc || t('device.renewOrderFallback') }}
              </span>
              <span class="ml-3 flex-none text-body font-medium">
                {{ formatAmount(record.amount, locale, t('device.notAvailable')) }}
              </span>
            </div>
            <div class="mt-2 flex items-center justify-between text-small text-text-secondary">
              <span>{{ t('device.orderStatus') }}</span>
              <Tag
                :label="paymentStatusText(record.state.payment)"
                :tone="PAYMENT_TONES[record.state.payment.kind]"
              />
            </div>
            <div class="mt-1 flex items-center justify-between text-small text-text-secondary">
              <span>{{ t('device.chargeStatus') }}</span>
              <Tag
                :label="chargeStatusText(record.state.charge)"
                :tone="CHARGE_TONES[record.state.charge.kind]"
              />
            </div>
            <div class="mt-1 flex items-start justify-between text-small text-text-secondary">
              <span class="flex-none">{{ t('device.createdAt') }}</span>
              <time class="ml-3 min-w-0 break-words text-right" :title="record.createdAt">
                {{ record.createdAt }}
              </time>
            </div>
            <div
              class="mt-1 flex flex-wrap items-start justify-between text-small text-text-secondary"
            >
              <span class="flex-none">{{ t('device.orderNumber') }}</span>
              <span
                class="ml-auto max-w-full flex-none break-all text-right"
                :title="record.orderNo"
              >
                {{ record.orderNo }}
              </span>
            </div>
            <div
              class="mt-1 flex flex-wrap items-start justify-between text-small text-text-secondary"
            >
              <span class="flex-none">{{ t('device.iccid') }}</span>
              <span
                class="ml-auto max-w-full flex-none break-all text-right"
                :title="record.iccid || t('device.notAvailable')"
              >
                {{ record.iccid || t('device.notAvailable') }}
              </span>
            </div>
          </li>
        </ul>
      </QueryState>
    </main>
  </div>
</template>
