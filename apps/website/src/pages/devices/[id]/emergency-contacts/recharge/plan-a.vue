<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import Tag from '~/components/Tag.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import {
  fetchMockEmergencyQuota,
  fetchMockEmergencyRechargePackages,
  fetchMockEmergencyRechargeRecords,
  submitMockEmergencyRechargeOrder,
  type EmergencyRechargeChannel,
  type EmergencyRechargePackage,
  type EmergencyRechargeRecord,
} from '~/api/emergency-quota'
import { formatAmount } from '~/utils/format'

const { t, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const selected = shallowRef<EmergencyRechargePackage | null>(null)
const confirming = shallowRef(false)
const payingHidden = shallowRef(false)
const successRecord = shallowRef<EmergencyRechargeRecord | null>(null)

const { state: packagesState, refetch: reloadPackages } = useQuery({
  key: ['emergency-quota-mock', 'packages'],
  query: fetchMockEmergencyRechargePackages,
})

const { state: quotaState, refetch: reloadQuota } = useQuery({
  key: () => ['emergency-quota-mock', 'quota', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyQuota(deviceId.value)
  },
})

const { state: recordsState, refetch: reloadRecords } = useQuery({
  key: () => ['emergency-quota-mock', 'records', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyRechargeRecords(deviceId.value)
  },
})

watch(
  () => packagesState.value.data,
  (packages) => {
    if (!packages) return
    selected.value = packages.find((item) => item.badge === 'recommend') ?? packages[0] ?? null
  },
  { immediate: true },
)

const packages = computed(() => packagesState.value.data ?? [])
const quota = computed(() => quotaState.value.data)
const records = computed(() => recordsState.value.data ?? [])
const ready = computed(
  () =>
    packagesState.value.data != null &&
    quotaState.value.data != null &&
    recordsState.value.data != null,
)

const pageStatus = computed<'pending' | 'error' | 'success'>(() => {
  const states = [packagesState.value, quotaState.value, recordsState.value]
  if (states.some((item) => item.status === 'error')) return 'error'
  if (states.some((item) => item.status === 'pending')) return 'pending'
  return 'success'
})
const pageError = computed(
  () => packagesState.value.error ?? quotaState.value.error ?? recordsState.value.error ?? null,
)

function retryFailed(): void {
  if (packagesState.value.status === 'error') void reloadPackages()
  if (quotaState.value.status === 'error') void reloadQuota()
  if (recordsState.value.status === 'error') void reloadRecords()
}

const orderMutation = useMutation({
  mutation: (input: { deviceId: number; packageId: string; channel: 'wechat' | 'alipay' }) =>
    submitMockEmergencyRechargeOrder(input),
})

const paying = computed(() => orderMutation.isLoading.value)
const confirmingPackage = computed(() =>
  confirming.value && !paying.value ? selected.value : null,
)

function select(pkg: EmergencyRechargePackage): void {
  if (paying.value) return
  selected.value = pkg
}

function perCreditHint(pkg: EmergencyRechargePackage): string {
  const fen = Math.round(pkg.priceFen / (pkg.count + pkg.bonusCount))
  return formatAmount(fen, locale.value, '')
}

function channelLabel(channel: EmergencyRechargeChannel): string {
  return channel === 'wechat'
    ? t('emergencyRechargeA.channelWechat')
    : t('emergencyRechargeA.channelAlipay')
}

function statusLabel(status: EmergencyRechargeRecord['status']): string {
  return status === 'paid'
    ? t('emergencyRechargeA.statusPaid')
    : t('emergencyRechargeA.statusFailed')
}

function formatDate(createdAt: number): string {
  return dateFormatter.format(new Date(createdAt))
}

async function confirmPay(): Promise<void> {
  const pkg = confirmingPackage.value
  const id = deviceId.value
  if (!pkg || id == null || paying.value) return
  payingHidden.value = false
  try {
    const record = await orderMutation.mutateAsync({
      deviceId: id,
      packageId: pkg.id,
      channel: 'wechat',
    })
    confirming.value = false
    successRecord.value = record
  } catch (error) {
    confirming.value = false
    showToast(
      userErrorMessage(error instanceof Error ? error : null, t('emergencyRechargeA.payFailed')),
      { type: 'error' },
    )
  }
}

async function finishSuccess(): Promise<void> {
  successRecord.value = null
  await queryCache.invalidateQueries({ key: ['emergency-quota-mock'] })
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeA.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="retryFailed()">
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <ul class="space-y-3" aria-hidden="true">
              <li v-for="n in 4" :key="n" class="rounded-standard bg-surface-elevated p-4">
                <span class="flex h-6 items-center">
                  <span class="h-5 w-1/3 rounded-small bg-surface-muted" />
                  <span class="ml-auto h-5 w-1/5 rounded-small bg-surface-muted" />
                </span>
                <span class="mt-2 flex h-5 items-center justify-between">
                  <span class="h-4 w-1/2 rounded-small bg-surface-muted" />
                  <span class="h-4 w-6 rounded-small bg-surface-muted" />
                </span>
              </li>
            </ul>
          </div>
        </template>
        <template v-if="ready && quota">
          <p class="text-small text-text-secondary tabular-nums">
            {{ t('emergencyRechargeA.remainingLine', { count: quota.remaining }) }}
          </p>

          <ul class="mt-3 space-y-3">
            <li v-for="pkg in packages" :key="pkg.id">
              <button
                type="button"
                class="block w-full rounded-standard p-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                :class="
                  selected?.id === pkg.id
                    ? 'bg-surface-field ring-2 ring-primary'
                    : 'bg-surface-elevated'
                "
                :aria-pressed="selected?.id === pkg.id"
                @click="select(pkg)"
              >
                <span class="flex items-center">
                  <span class="text-title-compact font-semibold tabular-nums">
                    {{ t('emergencyRechargeA.countLabel', { count: pkg.count }) }}
                  </span>
                  <Tag
                    v-if="pkg.bonusCount > 0"
                    tone="success"
                    class="ml-2"
                    :label="t('emergencyRechargeA.bonusTag', { count: pkg.bonusCount })"
                  />
                  <span
                    v-if="pkg.badge === 'recommend'"
                    class="ml-auto flex-none rounded-small bg-primary px-2 py-0.5 text-small font-medium text-primary-text"
                  >
                    {{ t('emergencyRechargeA.badgeRecommend') }}
                  </span>
                  <span
                    v-else-if="pkg.badge === 'value'"
                    class="ml-auto flex-none rounded-small bg-promo px-2 py-0.5 text-small font-medium text-white"
                  >
                    {{ t('emergencyRechargeA.badgeValue') }}
                  </span>
                </span>
                <span class="mt-2 flex items-center justify-between">
                  <span>
                    <span class="block text-header font-medium tabular-nums">
                      {{ formatAmount(pkg.priceFen, locale, '') }}
                    </span>
                    <span class="mt-0.5 block text-small text-text-secondary">
                      {{ t('emergencyRechargeA.perCredit', { price: perCreditHint(pkg) }) }}
                    </span>
                  </span>
                  <span
                    v-if="selected?.id === pkg.id"
                    class="flex-none text-xl text-primary i-ph-check-circle"
                    aria-hidden="true"
                  />
                </span>
              </button>
            </li>
          </ul>

          <button
            type="button"
            class="mt-4 btn-primary"
            :disabled="!selected || paying"
            @click="confirming = true"
          >
            {{ t('emergencyRechargeA.cta') }}
          </button>

          <section class="mt-6">
            <h2 class="page-title">{{ t('emergencyRechargeA.recordsTitle') }}</h2>
            <p
              v-if="records.length === 0"
              class="mt-2 card py-6 text-center text-body text-text-secondary"
            >
              {{ t('emergencyRechargeA.recordsEmpty') }}
            </p>
            <ul v-else class="mt-2 panel">
              <li
                v-for="record in records"
                :key="record.orderNo"
                class="flex items-center justify-between px-4 py-3"
              >
                <span class="min-w-0">
                  <span class="block text-body font-medium tabular-nums">
                    {{ t('emergencyRechargeA.countLabel', { count: record.count }) }}
                  </span>
                  <span class="mt-0.5 block text-small text-text-secondary">
                    {{ channelLabel(record.channel) }}
                  </span>
                </span>
                <span class="ml-3 flex-none text-right">
                  <span class="flex items-center justify-end">
                    <Tag
                      :label="statusLabel(record.status)"
                      :tone="record.status === 'paid' ? 'success' : 'danger'"
                    />
                    <span class="ml-2 text-body font-medium tabular-nums">
                      {{ formatAmount(record.priceFen, locale, '') }}
                    </span>
                  </span>
                  <span class="mt-0.5 block text-small text-text-secondary tabular-nums">
                    {{ formatDate(record.createdAt) }}
                  </span>
                </span>
              </li>
            </ul>
          </section>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirmingPackage"
      :title="t('emergencyRechargeA.confirmTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('emergencyRechargeA.payNow')"
      @cancel="confirming = false"
      @confirm="confirmPay"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium tabular-nums">
          {{ t('emergencyRechargeA.countLabel', { count: confirmingPackage.count }) }}
        </p>
        <p v-if="confirmingPackage.bonusCount > 0" class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeA.bonusTag', { count: confirmingPackage.bonusCount }) }}
        </p>
        <p class="mt-4 text-small text-text-secondary">
          {{ t('emergencyRechargeA.confirmAmount') }}
        </p>
        <p class="mt-1 text-title font-semibold text-primary tabular-nums">
          {{ formatAmount(confirmingPackage.priceFen, locale, '') }}
        </p>
      </div>
    </BaseModal>

    <BaseModal
      v-if="paying && !payingHidden"
      :title="t('emergencyRechargeA.payingTitle')"
      @cancel="payingHidden = true"
    >
      <div class="text-center">
        <span
          class="i-ph-spinner mx-auto block h-8 w-8 animate-spin text-text-secondary"
          aria-hidden="true"
        />
        <p class="mt-3 break-words text-body font-medium">
          {{ t('emergencyRechargeA.payingHint') }}
        </p>
      </div>
      <template #footer>
        <div class="space-y-3">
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

    <BaseModal v-if="successRecord" :title="t('emergencyRechargeA.paySuccessTitle')">
      <div class="text-center">
        <p class="break-words text-body font-medium tabular-nums">
          {{ t('emergencyRechargeA.paySuccessCount', { count: successRecord.count }) }}
        </p>
        <p class="mt-1 text-title font-semibold tabular-nums">
          {{ formatAmount(successRecord.priceFen, locale, '') }}
        </p>
      </div>
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="finishSuccess"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
