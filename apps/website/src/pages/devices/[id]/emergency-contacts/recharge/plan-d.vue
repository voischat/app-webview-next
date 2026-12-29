<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Tag from '~/components/Tag.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { formatAmount } from '~/utils/format'
import {
  fetchMockEmergencyQuota,
  fetchMockEmergencyRechargePackages,
  fetchMockEmergencyRechargeRecords,
  submitMockEmergencyRechargeOrder,
  type EmergencyRechargeChannel,
  type EmergencyRechargeInput,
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

const pageStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (
    quotaState.value.status === 'error' ||
    packagesState.value.status === 'error' ||
    recordsState.value.status === 'error'
  ) {
    return 'error'
  }
  if (
    quotaState.value.status === 'pending' ||
    packagesState.value.status === 'pending' ||
    recordsState.value.status === 'pending'
  ) {
    return 'pending'
  }
  return 'success'
})
const pageError = computed(
  () => quotaState.value.error ?? packagesState.value.error ?? recordsState.value.error,
)

function reload(): void {
  if (quotaState.value.status === 'error') void reloadQuota()
  if (packagesState.value.status === 'error') void reloadPackages()
  if (recordsState.value.status === 'error') void reloadRecords()
}

const selectedPackageId = shallowRef<string | null>(null)
const channel = shallowRef<EmergencyRechargeChannel>('wechat')
const moreOpen = shallowRef(false)
const paidRecord = shallowRef<EmergencyRechargeRecord | null>(null)

watch(
  () => packagesState.value.data,
  (packages) => {
    if (!packages?.length || selectedPackageId.value) return
    const recommended = packages.find((pkg) => pkg.badge === 'recommend') ?? packages[0]
    if (!recommended) return
    selectedPackageId.value = recommended.id
  },
  { immediate: true },
)

const packages = computed(() => packagesState.value.data ?? [])
const quickPackages = computed<EmergencyRechargePackage[]>(() => {
  if (packages.value.length <= 3) return [...packages.value]
  const cheapest = packages.value.reduce((min, pkg) => (pkg.priceFen < min.priceFen ? pkg : min))
  const priciest = packages.value.reduce((max, pkg) => (pkg.priceFen > max.priceFen ? pkg : max))
  const recommended = packages.value.find((pkg) => pkg.badge === 'recommend') ?? priciest
  const tiers: EmergencyRechargePackage[] = []
  for (const pkg of [cheapest, recommended, priciest]) {
    if (!tiers.some((tier) => tier.id === pkg.id)) tiers.push(pkg)
  }
  return tiers.sort((a, b) => a.priceFen - b.priceFen)
})

const selectedPackage = computed(
  () => packages.value.find((pkg) => pkg.id === selectedPackageId.value) ?? null,
)
const selectedAmount = computed(() =>
  formatAmount(selectedPackage.value?.priceFen ?? null, locale.value, t('device.notAvailable')),
)
const ctaLabel = computed(() => `${t('emergencyRechargeD.payNow')} ${selectedAmount.value}`)
const recentRecords = computed(() => recordsState.value.data?.slice(0, 3) ?? [])

function pkgTotal(pkg: EmergencyRechargePackage): number {
  return pkg.count + pkg.bonusCount
}

function tierLabel(pkg: EmergencyRechargePackage): string {
  return `${formatAmount(pkg.priceFen, locale.value, '')} · ${t('emergencyRechargeD.countUnit', { count: pkgTotal(pkg) })}`
}

function badgeLabel(pkg: EmergencyRechargePackage): string {
  return pkg.badge === 'recommend'
    ? t('emergencyRechargeD.badgeRecommend')
    : t('emergencyRechargeD.badgeValue')
}

function select(pkg: EmergencyRechargePackage): void {
  selectedPackageId.value = pkg.id
}

function recordDate(timestamp: number): string {
  const date = new Date(timestamp)
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${month}-${day}`
}

function recordLine(record: EmergencyRechargeRecord): string {
  return t('emergencyRechargeD.recordLine', {
    count: record.count,
    date: recordDate(record.createdAt),
    status:
      record.status === 'paid'
        ? t('emergencyRechargeD.statusPaid')
        : t('emergencyRechargeD.statusFailed'),
  })
}

const payMutation = useMutation({
  mutation: (input: EmergencyRechargeInput) => submitMockEmergencyRechargeOrder(input),
})

async function pay(): Promise<void> {
  const pkg = selectedPackage.value
  if (!pkg || deviceId.value == null || payMutation.isLoading.value) return
  try {
    const record = await payMutation.mutateAsync({
      deviceId: deviceId.value,
      packageId: pkg.id,
      channel: channel.value,
    })
    paidRecord.value = record
    await queryCache.invalidateQueries({ key: ['emergency-quota-mock'] })
  } catch {
    showToast(t('emergencyRechargeD.payFailed'), { type: 'error' })
  }
}

function finish(): void {
  paidRecord.value = null
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeD.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="packagesState.data && quotaState.data">
          <p class="text-body text-text-secondary tabular-nums">
            {{ t('emergencyRechargeD.quotaRemaining', { count: quotaState.data.remaining }) }}
          </p>

          <section class="mt-3" :aria-label="t('emergencyRechargeD.tiersTitle')">
            <div class="flex flex-wrap">
              <button
                v-for="pkg in quickPackages"
                :key="pkg.id"
                type="button"
                class="chip mb-2 mr-2"
                :class="pkg.id === selectedPackageId ? 'chip-selected' : 'chip-unselected'"
                :aria-pressed="pkg.id === selectedPackageId"
                @click="select(pkg)"
              >
                <span class="truncate">{{ tierLabel(pkg) }}</span>
                <Tag
                  v-if="pkg.badge"
                  class="ml-2 flex-none"
                  :label="badgeLabel(pkg)"
                  tone="danger"
                />
              </button>
            </div>
            <button
              type="button"
              class="mt-1 flex min-h-11 items-center px-1 text-left text-small text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
              :aria-expanded="moreOpen"
              @click="moreOpen = !moreOpen"
            >
              <span>
                {{
                  moreOpen
                    ? t('emergencyRechargeD.collapsePackages')
                    : t('emergencyRechargeD.morePackages')
                }}
              </span>
              <span
                class="ml-1 text-base"
                :class="moreOpen ? 'i-ph-caret-up' : 'i-ph-caret-down'"
                aria-hidden="true"
              />
            </button>
            <ul
              v-if="moreOpen"
              class="panel mt-2 overflow-hidden"
              role="radiogroup"
              :aria-label="t('emergencyRechargeD.morePackages')"
            >
              <li v-for="pkg in packages" :key="pkg.id">
                <button
                  type="button"
                  role="radio"
                  class="flex min-h-14 w-full items-center px-4 py-2 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                  :aria-checked="pkg.id === selectedPackageId"
                  @click="select(pkg)"
                >
                  <span
                    class="radio transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
                    :class="pkg.id === selectedPackageId ? 'radio-on' : 'radio-off'"
                    aria-hidden="true"
                  />
                  <span class="ml-3 min-w-0 flex-1">
                    <span class="block text-body">
                      {{ t('emergencyRechargeD.countUnit', { count: pkgTotal(pkg) }) }}
                    </span>
                    <Tag v-if="pkg.badge" class="mt-0.5" :label="badgeLabel(pkg)" tone="danger" />
                  </span>
                  <span class="ml-3 flex-none text-body font-medium tabular-nums">
                    {{ formatAmount(pkg.priceFen, locale, '') }}
                  </span>
                </button>
              </li>
            </ul>
          </section>

          <section
            class="panel mt-4 overflow-hidden"
            role="radiogroup"
            :aria-label="t('emergencyRechargeD.channelTitle')"
          >
            <button
              type="button"
              role="radio"
              class="flex min-h-14 w-full items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
              :aria-checked="channel === 'wechat'"
              @click="channel = 'wechat'"
            >
              <span
                class="flex h-7 w-7 flex-none items-center justify-center rounded-small bg-surface-field"
                aria-hidden="true"
              >
                <span class="i-ph-wechat-logo h-5 w-5 text-text-primary" />
              </span>
              <span class="ml-3 min-w-0 flex-1 text-body">
                {{ t('emergencyRechargeD.channelWechat') }}
              </span>
              <span
                class="radio"
                :class="channel === 'wechat' ? 'radio-on' : 'radio-off'"
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              role="radio"
              class="flex min-h-14 w-full items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
              :aria-checked="channel === 'alipay'"
              @click="channel = 'alipay'"
            >
              <span
                class="flex h-7 w-7 flex-none items-center justify-center rounded-small bg-surface-field text-small font-medium text-text-primary"
                aria-hidden="true"
              >
                支
              </span>
              <span class="ml-3 min-w-0 flex-1 text-body">
                {{ t('emergencyRechargeD.channelAlipay') }}
              </span>
              <span
                class="radio"
                :class="channel === 'alipay' ? 'radio-on' : 'radio-off'"
                aria-hidden="true"
              />
            </button>
          </section>

          <section class="mt-5">
            <template v-if="!paidRecord">
              <button
                type="button"
                class="btn-primary"
                :disabled="payMutation.isLoading.value || !selectedPackage"
                @click="pay"
              >
                {{ ctaLabel }}
              </button>
              <p class="mt-2 text-center text-small text-text-secondary">
                {{ t('emergencyRechargeD.quickCaption') }}
              </p>
            </template>
            <div v-else class="card text-center" role="status">
              <span class="i-ph-check-circle h-6 w-6 text-status-online" aria-hidden="true" />
              <p class="mt-1 text-header font-medium text-text-primary">
                {{ t('emergencyRechargeD.successTitle') }} ·
                {{ t('emergencyRechargeD.successCredited', { count: paidRecord.count }) }}
              </p>
              <button
                type="button"
                class="mt-3 min-h-12 w-full rounded-button bg-surface-field text-body text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-muted motion-reduce:transition-none"
                @click="finish"
              >
                {{ t('emergencyRechargeD.done') }}
              </button>
            </div>
          </section>

          <section v-if="recentRecords.length" class="mt-6">
            <p class="text-small text-text-secondary">
              {{ t('emergencyRechargeD.recentTitle') }}
            </p>
            <ul class="mt-1 space-y-1 text-small text-text-secondary">
              <li v-for="record in recentRecords" :key="record.orderNo">
                {{ recordLine(record) }}
              </li>
            </ul>
          </section>
        </template>
      </QueryState>
    </main>

    <div
      v-if="payMutation.isLoading.value"
      class="z-modal fixed inset-0 flex flex-col items-center justify-center bg-surface"
      role="status"
    >
      <span class="i-ph-spinner h-8 w-8 animate-spin text-text-secondary" aria-hidden="true" />
      <p class="mt-4 text-body text-text-primary">{{ t('emergencyRechargeD.paying') }}</p>
      <p class="mt-1 text-title font-semibold text-text-primary tabular-nums">
        {{ selectedAmount }}
      </p>
    </div>
  </div>
</template>
