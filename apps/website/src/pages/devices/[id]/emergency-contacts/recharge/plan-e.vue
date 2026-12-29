<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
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
  type EmergencyRechargePackage,
  type EmergencyRechargeRecord,
} from '~/api/emergency-quota'

const MONTHLY_USAGE = 10
const LOW_REMAINING = 5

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
  const states = [quotaState.value, packagesState.value, recordsState.value]
  if (states.some((item) => item.status === 'error')) return 'error'
  if (states.some((item) => item.status === 'pending')) return 'pending'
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

const quota = computed(() => quotaState.value.data ?? null)
const packages = computed(() => packagesState.value.data ?? [])
const records = computed(() => recordsState.value.data ?? [])

const selectedId = shallowRef('ecr-100')
const selectedPackage = computed(
  () => packages.value.find((item) => item.id === selectedId.value) ?? null,
)

const confirming = shallowRef(false)
const payingHidden = shallowRef(false)
const successRecord = shallowRef<EmergencyRechargeRecord | null>(null)

const orderMutation = useMutation({
  mutation: (input: { deviceId: number; packageId: string }) =>
    submitMockEmergencyRechargeOrder({
      deviceId: input.deviceId,
      packageId: input.packageId,
      channel: 'wechat',
    }),
})

const busy = computed(() => orderMutation.isLoading.value)
const paying = computed(() => busy.value && !payingHidden.value)
const lowRemaining = computed(() => quota.value != null && quota.value.remaining <= LOW_REMAINING)

function reassuranceMonths(pkg: EmergencyRechargePackage): number {
  return Math.floor((pkg.count + pkg.bonusCount) / MONTHLY_USAGE)
}

function priceLabel(priceFen: number): string {
  return formatAmount(priceFen, locale.value, t('device.notAvailable'))
}

function creditsLabel(pkg: EmergencyRechargePackage): string {
  return t('emergencyRechargeE.packageCredits', { count: pkg.count + pkg.bonusCount })
}

function selectPackage(pkg: EmergencyRechargePackage): void {
  if (busy.value) return
  selectedId.value = pkg.id
}

function openConfirm(): void {
  if (!selectedPackage.value || busy.value) return
  confirming.value = true
}

async function confirmOrder(): Promise<void> {
  const pkg = selectedPackage.value
  if (!pkg || deviceId.value == null || busy.value) return
  confirming.value = false
  payingHidden.value = false
  try {
    const record = await orderMutation.mutateAsync({ deviceId: deviceId.value, packageId: pkg.id })
    successRecord.value = record
  } catch {
    showToast(t('emergencyRechargeE.orderFailed'), { type: 'error' })
  }
}

async function closeSuccess(): Promise<void> {
  successRecord.value = null
  await queryCache.invalidateQueries({ key: ['emergency-quota-mock'] })
}

function recordDateLabel(createdAt: number): string {
  const date = new Date(createdAt)
  return t('emergencyRechargeE.recordDate', { month: date.getMonth() + 1, day: date.getDate() })
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeE.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="quota && packages.length > 0">
          <section class="card text-center">
            <div class="relative mx-auto h-24 w-24" aria-hidden="true">
              <span
                class="flex h-full w-full items-center justify-center rounded-full bg-surface-muted"
              >
                <span class="i-ph-shield-check text-5xl text-primary" />
              </span>
              <span
                class="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border-2 border-surface bg-surface-elevated"
              >
                <span class="i-ph-heart text-lg text-danger" />
              </span>
            </div>
            <h2 class="mt-3 text-title-compact font-semibold text-text-primary">
              {{ t('emergencyRechargeE.heroHeadline') }}
            </h2>
            <p class="mt-1 text-small text-text-secondary">
              {{ t('emergencyRechargeE.heroSub') }}
            </p>
            <p class="mt-4 text-small text-text-secondary">
              {{ t('emergencyRechargeE.heroRemainingLabel') }}
            </p>
            <p class="mt-0.5 flex items-baseline justify-center">
              <span class="text-title font-semibold text-primary tabular-nums">
                {{ quota.remaining }}
              </span>
              <span class="ml-1 text-header font-medium text-text-secondary">
                {{ t('emergencyRechargeE.heroRemainingUnit') }}
              </span>
            </p>
            <p
              v-if="lowRemaining"
              class="mx-auto mt-3 flex max-w-xs items-center justify-center rounded-small bg-surface-field px-3 py-2 text-small text-text-secondary"
            >
              <span class="i-ph-heart mr-1.5 flex-none text-primary" aria-hidden="true" />
              {{ t('emergencyRechargeE.heroLowNote') }}
            </p>
          </section>

          <section class="mt-4">
            <h2 class="page-title">{{ t('emergencyRechargeE.packagesTitle') }}</h2>
            <ul class="mt-2 space-y-3">
              <li v-for="pkg in packages" :key="pkg.id">
                <button
                  type="button"
                  class="block w-full rounded-standard bg-surface-elevated p-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
                  :class="pkg.id === selectedId ? 'ring-2 ring-primary' : ''"
                  :aria-pressed="pkg.id === selectedId"
                  :disabled="busy"
                  @click="selectPackage(pkg)"
                >
                  <span class="flex items-center">
                    <span class="min-w-0 truncate font-medium">
                      {{ t(`emergencyRechargeE.packages.${pkg.id}.name`) }}
                    </span>
                    <span
                      v-if="pkg.badge === 'recommend'"
                      class="ml-2 flex-none rounded-full bg-primary px-2 py-0.5 text-small text-primary-text"
                    >
                      {{ t('emergencyRechargeE.packageBadgeRecommend') }}
                    </span>
                    <span
                      v-else-if="pkg.badge === 'value'"
                      class="ml-2 flex-none rounded-full bg-surface-field px-2 py-0.5 text-small text-primary"
                    >
                      {{ t('emergencyRechargeE.packageBadgeValue') }}
                    </span>
                    <span class="ml-auto flex flex-none items-center">
                      <span
                        v-if="pkg.id === selectedId"
                        class="i-ph-check-circle text-xl text-primary"
                        aria-hidden="true"
                      />
                      <span
                        class="text-title-compact font-semibold text-primary tabular-nums"
                        :class="pkg.id === selectedId ? 'ml-1' : ''"
                      >
                        {{ priceLabel(pkg.priceFen) }}
                      </span>
                    </span>
                  </span>
                  <span class="mt-1 flex items-center justify-between">
                    <span class="text-small text-text-secondary">{{ creditsLabel(pkg) }}</span>
                    <span class="ml-3 flex-none text-small text-text-secondary">
                      {{
                        t('emergencyRechargeE.packageReassurance', {
                          months: reassuranceMonths(pkg),
                        })
                      }}
                    </span>
                  </span>
                </button>
              </li>
            </ul>
            <p class="mt-2 text-center text-small text-text-secondary">
              {{ t('emergencyRechargeE.usageAssumption', { perMonth: MONTHLY_USAGE }) }}
            </p>
          </section>

          <nav class="mt-4 panel" :aria-label="t('emergencyRechargeE.proxyTitle')">
            <button
              type="button"
              class="min-h-14 w-full flex items-center justify-between px-4 py-3 text-left text-body disabled:opacity-60"
              disabled
            >
              <span class="min-w-0">
                <span class="flex items-center">
                  <span class="font-medium">{{ t('emergencyRechargeE.proxyTitle') }}</span>
                  <span
                    class="ml-2 flex-none rounded-full bg-surface-field px-2 py-0.5 text-small text-text-secondary"
                  >
                    {{ t('emergencyRechargeE.proxyBadge') }}
                  </span>
                </span>
                <span class="mt-0.5 block text-small text-text-secondary">
                  {{ t('emergencyRechargeE.proxyDesc') }}
                </span>
              </span>
              <span
                class="ml-2 flex-none text-xl text-text-secondary i-ph-lock-simple"
                aria-hidden="true"
              />
            </button>
          </nav>

          <button
            type="button"
            class="mt-4 btn-primary"
            :disabled="!selectedPackage || busy"
            @click="openConfirm"
          >
            {{ t('emergencyRechargeE.cta') }}
          </button>

          <section v-if="records.length > 0" class="mt-4">
            <h2 class="page-title">{{ t('emergencyRechargeE.recordsTitle') }}</h2>
            <ul class="panel divide-surface-muted mt-2 divide-y">
              <li
                v-for="record in records"
                :key="record.orderNo"
                class="flex items-center justify-between px-4 py-3"
              >
                <span class="min-w-0">
                  <span class="block text-small text-text-secondary tabular-nums">
                    {{ recordDateLabel(record.createdAt) }}
                  </span>
                  <span class="mt-0.5 block text-body font-medium">
                    {{ t('emergencyRechargeE.recordCredit', { count: record.count }) }}
                  </span>
                </span>
                <span
                  class="ml-3 flex-none text-small"
                  :class="record.status === 'paid' ? 'text-primary' : 'text-danger'"
                >
                  {{
                    record.status === 'paid'
                      ? t('emergencyRechargeE.recordPaid')
                      : t('emergencyRechargeE.recordFailed')
                  }}
                </span>
              </li>
            </ul>
          </section>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirming && selectedPackage"
      :title="t('emergencyRechargeE.confirmTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="confirming = false"
      @confirm="confirmOrder"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">
          {{ t(`emergencyRechargeE.packages.${selectedPackage.id}.name`) }}
        </p>
        <p class="mt-1 text-title font-semibold text-primary">
          {{ priceLabel(selectedPackage.priceFen) }}
        </p>
        <p class="mt-3 break-words text-small text-text-secondary">
          {{
            t('emergencyRechargeE.confirmBody', {
              count: selectedPackage.count + selectedPackage.bonusCount,
            })
          }}
        </p>
      </div>
    </BaseModal>

    <BaseModal
      v-if="paying"
      :title="t('emergencyRechargeE.payingTitle')"
      @cancel="payingHidden = true"
    >
      <div class="text-center" role="status">
        <span class="mx-auto flex h-10 w-10 items-center justify-center">
          <span class="i-ph-spinner h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        </span>
        <p v-if="selectedPackage" class="mt-2 break-words text-body font-medium">
          {{ t(`emergencyRechargeE.packages.${selectedPackage.id}.name`) }}
        </p>
        <p class="mt-3 text-small text-text-secondary">
          {{ t('emergencyRechargeE.payingHint') }}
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

    <BaseModal v-if="successRecord" :title="t('emergencyRechargeE.successTitle')">
      <div class="text-center">
        <span class="mx-auto flex h-10 w-10 items-center justify-center">
          <span class="i-ph-shield-check h-9 w-9 text-primary" aria-hidden="true" />
        </span>
        <p class="mt-2 break-words text-body">
          {{ t('emergencyRechargeE.successBody', { count: successRecord.count }) }}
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
