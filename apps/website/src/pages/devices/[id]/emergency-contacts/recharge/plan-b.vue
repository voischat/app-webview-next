<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { formatAmount } from '~/utils/format'
import { userErrorMessage } from '~/utils/user-error'
import {
  fetchMockEmergencyQuota,
  fetchMockEmergencyRechargePackages,
  fetchMockEmergencyRechargeRecords,
  submitMockEmergencyRechargeOrder,
  type EmergencyRechargePackage,
  type EmergencyRechargeRecord,
} from '~/api/emergency-quota'

const { t, locale } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state: quotaState, refetch: reloadQuota } = useQuery({
  key: () => ['emergency-quota-mock', 'quota', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyQuota(deviceId.value)
  },
})

const { state: packagesState, refetch: reloadPackages } = useQuery({
  key: ['emergency-quota-mock', 'packages'],
  query: fetchMockEmergencyRechargePackages,
})

const { state: recordsState, refetch: reloadRecords } = useQuery({
  key: () => ['emergency-quota-mock', 'records', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyRechargeRecords(deviceId.value)
  },
})

const quota = computed(() => quotaState.value.data ?? null)
const packages = computed(() => packagesState.value.data ?? [])
const records = computed(() => recordsState.value.data ?? [])

const pageStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (
    quotaState.value.status === 'error' ||
    packagesState.value.status === 'error' ||
    recordsState.value.status === 'error'
  )
    return 'error'
  if (
    quotaState.value.status === 'pending' ||
    packagesState.value.status === 'pending' ||
    recordsState.value.status === 'pending'
  )
    return 'pending'
  return 'success'
})
const pageError = computed(
  () => quotaState.value.error ?? packagesState.value.error ?? recordsState.value.error ?? null,
)

function reload(): void {
  if (quotaState.value.status === 'error') void reloadQuota()
  if (packagesState.value.status === 'error') void reloadPackages()
  if (recordsState.value.status === 'error') void reloadRecords()
}

const RING_RADIUS = 64
const RING_CIRCUMFERENCE = Math.PI * 2 * RING_RADIUS
const ringAnimated = shallowRef(false)
let ringFrame = 0

watch(
  () => quota.value != null,
  (ready) => {
    if (!ready || ringAnimated.value) return
    cancelAnimationFrame(ringFrame)
    ringFrame = requestAnimationFrame(() => {
      ringFrame = requestAnimationFrame(() => {
        ringAnimated.value = true
      })
    })
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(ringFrame))

const ringFraction = computed(() => {
  const data = quota.value
  if (!data || data.totalPurchased <= 0) return 0
  return Math.min(1, Math.max(0, data.remaining / data.totalPurchased))
})
const ringOffset = computed(
  () => RING_CIRCUMFERENCE * (1 - (ringAnimated.value ? ringFraction.value : 0)),
)

const tierIndex = shallowRef(0)
const tierDefaulted = shallowRef(false)

watch(packages, (list) => {
  if (tierDefaulted.value || list.length === 0) return
  const recommend = list.findIndex((pkg) => pkg.badge === 'recommend')
  if (recommend >= 0) tierIndex.value = recommend
  tierDefaulted.value = true
})

const selectedPackage = computed(() => packages.value[tierIndex.value] ?? null)

function stepTier(delta: number): void {
  const max = packages.value.length - 1
  if (max < 0) return
  tierIndex.value = Math.min(max, Math.max(0, tierIndex.value + delta))
}

function creditsOf(pkg: EmergencyRechargePackage): number {
  return pkg.count + pkg.bonusCount
}

function unitPrice(pkg: EmergencyRechargePackage): string {
  const credits = creditsOf(pkg)
  const fen = credits > 0 ? pkg.priceFen / credits : pkg.priceFen
  return `¥${(fen / 100).toFixed(2)}`
}

const tierPrice = computed(() =>
  selectedPackage.value
    ? formatAmount(selectedPackage.value.priceFen, locale.value, t('device.notAvailable'))
    : t('device.notAvailable'),
)

const prevTierHint = computed(() => {
  const pkg = selectedPackage.value
  if (!pkg || tierIndex.value <= 0) return null
  const prev = packages.value[tierIndex.value - 1]
  if (!prev) return null
  const moreCredits = creditsOf(pkg) - creditsOf(prev)
  if (moreCredits <= 0) return null
  return t('emergencyRechargeB.stepper.prevTier', {
    count: moreCredits,
    price: formatAmount(pkg.priceFen - prev.priceFen, locale.value, t('device.notAvailable')),
  })
})

const confirming = shallowRef(false)
const paying = shallowRef(false)
const successRecord = shallowRef<EmergencyRechargeRecord | null>(null)

const rechargeMutation = useMutation({
  mutation: (input: { deviceId: number; packageId: string }) =>
    submitMockEmergencyRechargeOrder({ ...input, channel: 'wechat' }),
})

const ctaLabel = computed(() => t('emergencyRechargeB.cta.payNow', { price: tierPrice.value }))

function openConfirm(): void {
  if (!selectedPackage.value || paying.value) return
  confirming.value = true
}

async function submitPay(): Promise<void> {
  const pkg = selectedPackage.value
  if (!pkg || paying.value) return
  if (deviceId.value == null) {
    showToast(t('device.invalidId'), { type: 'error' })
    return
  }
  confirming.value = false
  paying.value = true
  try {
    const record = await rechargeMutation.mutateAsync({
      deviceId: deviceId.value,
      packageId: pkg.id,
    })
    paying.value = false
    successRecord.value = record
  } catch (error) {
    paying.value = false
    showToast(
      userErrorMessage(error instanceof Error ? error : null, t('emergencyRechargeB.error.submit')),
      { type: 'error' },
    )
  }
}

const newRemaining = computed(() => {
  const record = successRecord.value
  const data = quota.value
  if (!record || !data) return null
  return data.remaining + record.count
})

async function closeSuccess(): Promise<void> {
  successRecord.value = null
  await queryCache.invalidateQueries({ key: ['emergency-quota-mock'] })
}

const dateFormatters = new Map<string, Intl.DateTimeFormat>()

function formatDate(timestamp: number): string {
  let formatter = dateFormatters.get(locale.value)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    dateFormatters.set(locale.value, formatter)
  }
  const parts = formatter.formatToParts(timestamp)
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeB.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="quotaState.data && selectedPackage">
          <section class="card text-center">
            <h2 class="sr-only">{{ t('emergencyRechargeB.meter.title') }}</h2>
            <div class="relative mx-auto h-40 w-40">
              <svg viewBox="0 0 160 160" class="h-full w-full" aria-hidden="true">
                <circle
                  cx="80"
                  cy="80"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="12"
                  class="text-surface-muted"
                />
                <circle
                  cx="80"
                  cy="80"
                  :r="RING_RADIUS"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="12"
                  stroke-linecap="round"
                  :stroke-dasharray="RING_CIRCUMFERENCE"
                  :stroke-dashoffset="ringOffset"
                  transform="rotate(-90 80 80)"
                  class="text-primary transition-[stroke-dashoffset] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none"
                />
              </svg>
              <div class="absolute inset-0 flex flex-col items-center justify-center">
                <p class="text-title font-semibold tabular-nums">
                  {{ quotaState.data.remaining }}
                </p>
                <p class="mt-1 text-small text-text-secondary">
                  {{ t('emergencyRechargeB.meter.remainingLabel') }}
                </p>
              </div>
            </div>
            <div class="mt-4 flex text-left text-small">
              <div class="min-w-0 flex-1 rounded-small bg-surface-field px-3 py-2">
                <p class="text-text-secondary">{{ t('emergencyRechargeB.meter.usedLabel') }}</p>
                <p class="mt-0.5 font-medium tabular-nums">
                  {{ quotaState.data.totalUsed }}
                </p>
              </div>
              <div class="ml-2 min-w-0 flex-1 rounded-small bg-surface-field px-3 py-2">
                <p class="text-text-secondary">
                  {{ t('emergencyRechargeB.meter.purchasedLabel') }}
                </p>
                <p class="mt-0.5 font-medium tabular-nums">
                  {{ quotaState.data.totalPurchased }}
                </p>
              </div>
            </div>
          </section>

          <section class="mt-4">
            <h2 class="page-title">{{ t('emergencyRechargeB.stepper.title') }}</h2>
            <div class="mt-2 panel p-4">
              <div class="flex items-center">
                <button
                  type="button"
                  class="press h-11 w-11 flex-none rounded-small bg-surface-field text-text-primary"
                  :aria-label="t('emergencyRechargeB.stepper.decrease')"
                  :disabled="tierIndex === 0"
                  @click="stepTier(-1)"
                >
                  <span class="i-ph-minus-bold text-xl" aria-hidden="true" />
                </button>
                <div class="min-w-0 flex-1 px-2 text-center" aria-live="polite">
                  <span
                    v-if="selectedPackage.badge === 'recommend'"
                    class="inline-block rounded-full bg-primary px-2 py-0.5 text-small text-primary-text"
                  >
                    {{ t('emergencyRechargeB.stepper.badgeRecommend') }}
                  </span>
                  <p class="mt-1 text-title-compact font-semibold">
                    {{
                      t('emergencyRechargeB.stepper.countLabel', { count: selectedPackage.count })
                    }}
                  </p>
                  <p v-if="selectedPackage.bonusCount > 0" class="mt-0.5 text-small text-primary">
                    {{
                      t('emergencyRechargeB.stepper.bonus', {
                        count: selectedPackage.bonusCount,
                      })
                    }}
                  </p>
                  <p class="mt-2 text-title font-semibold text-primary tabular-nums">
                    {{ tierPrice }}
                  </p>
                  <p class="mt-1 text-small text-text-secondary">
                    {{
                      t('emergencyRechargeB.stepper.unitPrice', {
                        price: unitPrice(selectedPackage),
                      })
                    }}
                  </p>
                  <p v-if="prevTierHint" class="mt-0.5 text-small text-text-secondary">
                    {{ prevTierHint }}
                  </p>
                </div>
                <button
                  type="button"
                  class="press h-11 w-11 flex-none rounded-small bg-surface-field text-text-primary"
                  :aria-label="t('emergencyRechargeB.stepper.increase')"
                  :disabled="tierIndex >= packages.length - 1"
                  @click="stepTier(1)"
                >
                  <span class="i-ph-plus-bold text-xl" aria-hidden="true" />
                </button>
              </div>
            </div>
            <button
              type="button"
              class="btn-primary mt-4"
              :disabled="paying"
              :aria-busy="paying"
              @click="openConfirm"
            >
              {{ ctaLabel }}
            </button>
          </section>

          <section class="mt-4">
            <h2 class="page-title">{{ t('emergencyRechargeB.records.title') }}</h2>
            <div class="mt-2 card">
              <p v-if="records.length === 0" class="py-6 text-center text-body text-text-secondary">
                {{ t('emergencyRechargeB.records.empty') }}
              </p>
              <ol v-else class="space-y-4">
                <li v-for="record in records" :key="record.orderNo" class="flex items-start">
                  <span
                    class="mt-1.5 h-2.5 w-2.5 flex-none rounded-full"
                    :class="record.status === 'paid' ? 'bg-primary' : 'bg-danger'"
                    aria-hidden="true"
                  />
                  <span class="ml-3 min-w-0 flex-1">
                    <span class="block text-body">
                      {{ t('emergencyRechargeB.stepper.countLabel', { count: record.count }) }}
                    </span>
                    <span class="mt-0.5 block text-small text-text-secondary tabular-nums">
                      {{ formatDate(record.createdAt) }}
                    </span>
                  </span>
                  <span class="ml-3 flex-none text-right">
                    <span class="block text-body tabular-nums">
                      {{ formatAmount(record.priceFen, locale, t('device.notAvailable')) }}
                    </span>
                    <span
                      class="mt-0.5 block text-small"
                      :class="record.status === 'paid' ? 'text-text-secondary' : 'text-danger'"
                    >
                      {{
                        record.status === 'paid'
                          ? t('emergencyRechargeB.records.statusPaid')
                          : t('emergencyRechargeB.records.statusFailed')
                      }}
                    </span>
                  </span>
                </li>
              </ol>
            </div>
          </section>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirming && selectedPackage"
      :title="t('emergencyRechargeB.confirm.title')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="ctaLabel"
      @cancel="confirming = false"
      @confirm="submitPay"
    >
      <div class="text-center">
        <p class="text-body font-medium">
          {{ t('emergencyRechargeB.stepper.countLabel', { count: selectedPackage.count }) }}
        </p>
        <p class="mt-1 text-title font-semibold text-primary">
          {{ tierPrice }}
        </p>
        <p class="mt-3 text-small text-text-secondary">
          {{ t('emergencyRechargeB.confirm.channel') }}
        </p>
        <p class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeB.confirm.mockNote') }}
        </p>
      </div>
    </BaseModal>

    <BaseModal v-if="paying" :title="t('emergencyRechargeB.paying.title')" :dismissible="false">
      <div class="text-center">
        <p v-if="selectedPackage" class="text-body font-medium">
          {{ t('emergencyRechargeB.stepper.countLabel', { count: selectedPackage.count }) }}
        </p>
        <p class="mt-1 text-title font-semibold">
          {{ tierPrice }}
        </p>
      </div>
      <template #footer>
        <p class="flex items-center justify-center text-small text-text-secondary">
          <span class="mr-2 h-4 w-4 flex-none i-ph-spinner animate-spin" aria-hidden="true" />
          <span>{{ t('emergencyRechargeB.paying.hint') }}</span>
        </p>
      </template>
    </BaseModal>

    <BaseModal v-if="successRecord" :title="t('emergencyRechargeB.success.title')">
      <div class="text-center">
        <p class="text-body font-medium">
          {{ t('emergencyRechargeB.stepper.countLabel', { count: successRecord.count }) }}
        </p>
        <p class="mt-1 text-title font-semibold">
          {{ formatAmount(successRecord.priceFen, locale, t('device.notAvailable')) }}
        </p>
        <p v-if="newRemaining != null" class="mt-3 text-small text-primary">
          {{ t('emergencyRechargeB.success.remaining', { count: newRemaining }) }}
        </p>
      </div>
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="closeSuccess"
          >
            {{ t('modal.ok') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </div>
</template>
