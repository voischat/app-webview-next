<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import Tag from '~/components/Tag.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import {
  fetchMockEmergencyQuota,
  fetchMockEmergencyRechargePackages,
  fetchMockEmergencyRechargeRecords,
  submitMockEmergencyRechargeOrder,
  type EmergencyRechargePackage,
} from '~/api/emergency-quota'
import { formatAmount } from '~/utils/format'
import { userErrorMessage } from '~/utils/user-error'

type PlanKey = 'monthly' | 'yearly' | 'single'

interface PlanMeta {
  packageId: string
  nameKey: string
  periodKey: string
  periodUnitKey?: string
  recommend?: boolean
}

const planMeta = {
  monthly: {
    packageId: 'ecr-50',
    nameKey: 'emergencyRechargeC.plans.monthly.name',
    periodKey: 'emergencyRechargeC.plans.monthly.period',
    periodUnitKey: 'emergencyRechargeC.plans.monthly.periodUnit',
  },
  yearly: {
    packageId: 'ecr-200',
    nameKey: 'emergencyRechargeC.plans.yearly.name',
    periodKey: 'emergencyRechargeC.plans.yearly.period',
    periodUnitKey: 'emergencyRechargeC.plans.yearly.periodUnit',
    recommend: true,
  },
  single: {
    packageId: 'ecr-100',
    nameKey: 'emergencyRechargeC.plans.single.name',
    periodKey: 'emergencyRechargeC.plans.single.period',
  },
} satisfies Record<PlanKey, PlanMeta>

const planOrder: PlanKey[] = ['monthly', 'yearly', 'single']

const planBenefits = {
  monthly: [
    'emergencyRechargeC.benefits.lowAlert',
    'emergencyRechargeC.benefits.balanceAlert',
    'emergencyRechargeC.benefits.expireAlert',
  ],
  yearly: [
    'emergencyRechargeC.benefits.lowAlert',
    'emergencyRechargeC.benefits.balanceAlert',
    'emergencyRechargeC.benefits.expireAlert',
  ],
  single: [
    'emergencyRechargeC.benefits.lowAlert',
    'emergencyRechargeC.benefits.balanceAlert',
    'emergencyRechargeC.benefits.noAutoCharge',
  ],
} satisfies Record<PlanKey, string[]>

interface PlanCard {
  key: PlanKey
  meta: PlanMeta
  pkg: EmergencyRechargePackage
  grant: number
  unitFen: number
}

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

const quota = computed(() => quotaState.value.data ?? null)

const pageStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (quotaState.value.status === 'error' || packagesState.value.status === 'error') return 'error'
  if (quotaState.value.status === 'pending' || packagesState.value.status === 'pending')
    return 'pending'
  return 'success'
})
const pageError = computed(() => quotaState.value.error ?? packagesState.value.error ?? null)

function reload(): void {
  if (quotaState.value.status === 'error') void reloadQuota()
  if (packagesState.value.status === 'error') void reloadPackages()
}

const planCards = computed<PlanCard[]>(() => {
  const packages = packagesState.value.data
  if (!packages) return []
  const cards: PlanCard[] = []
  for (const key of planOrder) {
    const meta = planMeta[key]
    const pkg = packages.find((item) => item.id === meta.packageId)
    if (!pkg) continue
    const grant = pkg.count + pkg.bonusCount
    cards.push({ key, meta, pkg, grant, unitFen: pkg.priceFen / grant })
  }
  return cards
})

const yearlySaveFen = computed(() => {
  const monthly = planCards.value.find((plan) => plan.key === 'monthly')
  const yearly = planCards.value.find((plan) => plan.key === 'yearly')
  if (!monthly || !yearly) return null
  return Math.max(0, Math.round(monthly.unitFen * yearly.grant) - yearly.pkg.priceFen)
})

const yearlySaveText = computed(() => {
  const save = yearlySaveFen.value
  return save === null ? null : formatAmount(save, locale.value, t('device.notAvailable'))
})

const bareUnitFen = computed(() => {
  const bare = packagesState.value.data?.find((item) => item.id === 'ecr-10')
  return bare ? bare.priceFen / (bare.count + bare.bonusCount) : null
})

const selectedKey = shallowRef<PlanKey>('yearly')
const selected = computed(
  () => planCards.value.find((plan) => plan.key === selectedKey.value) ?? null,
)

function selectPlan(key: PlanKey): void {
  selectedKey.value = key
}

type PayStep = 'idle' | 'confirm' | 'paying' | 'success'

const payStep = shallowRef<PayStep>('idle')
const confirmedPlan = shallowRef<PlanCard | null>(null)
const successGrant = shallowRef(0)

const orderMutation = useMutation({
  mutation: (input: { deviceId: number; packageId: string }) =>
    submitMockEmergencyRechargeOrder({
      deviceId: input.deviceId,
      packageId: input.packageId,
      channel: 'wechat',
    }),
})

function openConfirm(): void {
  if (!selected.value || payStep.value !== 'idle') return
  payStep.value = 'confirm'
}

async function confirmOrder(): Promise<void> {
  const plan = selected.value
  const id = deviceId.value
  if (!plan || id === null || orderMutation.isLoading.value) return
  confirmedPlan.value = plan
  payStep.value = 'paying'
  try {
    const record = await orderMutation.mutateAsync({ deviceId: id, packageId: plan.pkg.id })
    successGrant.value = record.count
    payStep.value = 'success'
  } catch (error) {
    confirmedPlan.value = null
    payStep.value = 'idle'
    showToast(userErrorMessage(error instanceof Error ? error : null, t('error.networkError')), {
      type: 'error',
    })
  }
}

async function finishSuccess(): Promise<void> {
  payStep.value = 'idle'
  confirmedPlan.value = null
  const id = deviceId.value
  if (id !== null) {
    await queryCache.invalidateQueries({ key: ['emergency-quota-mock', 'quota', id] })
  }
}

const recordsOpen = shallowRef(false)

const { state: recordsState, refetch: reloadRecords } = useQuery({
  key: () => ['emergency-quota-mock', 'records', deviceId.value],
  enabled: () => recordsOpen.value,
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyRechargeRecords(deviceId.value)
  },
})

const records = computed(() => recordsState.value.data ?? [])

function toggleRecords(): void {
  recordsOpen.value = !recordsOpen.value
}

function planPrice(plan: PlanCard): string {
  return formatAmount(plan.pkg.priceFen, locale.value, t('device.notAvailable'))
}

function planPerCredit(unitFen: number): string {
  return t('emergencyRechargeC.perCredit', {
    amount: formatAmount(unitFen, locale.value, t('device.notAvailable')),
  })
}

function packageLabel(packageId: string, count: number): string {
  const plan = planCards.value.find((item) => item.pkg.id === packageId)
  return plan ? t(plan.meta.nameKey) : t('emergencyRechargeC.records.otherPackage', { n: count })
}

const RECORD_STATUS = {
  paid: { labelKey: 'emergencyRechargeC.records.statusPaid', tone: 'success' },
  failed: { labelKey: 'emergencyRechargeC.records.statusFailed', tone: 'danger' },
} as const

const recordDateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }),
)
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeC.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="quota">
          <section class="card text-center">
            <p class="text-small text-text-secondary">
              {{ t('emergencyRechargeC.quota.remaining') }}
            </p>
            <p class="mt-1 text-title font-semibold text-primary tabular-nums">
              {{ quota.remaining }}
            </p>
            <p class="mt-1 text-small text-text-secondary tabular-nums">
              {{ t('emergencyRechargeC.quota.usedSummary', { n: quota.totalUsed }) }}
            </p>
          </section>

          <p class="mt-3 text-small text-text-secondary">
            {{ t('emergencyRechargeC.subtitle') }}
          </p>

          <section class="mt-3">
            <h2 class="sr-only">{{ t('emergencyRechargeC.plans.title') }}</h2>
            <ul class="space-y-3">
              <li v-for="plan in planCards" :key="plan.key">
                <button
                  type="button"
                  class="card block w-full border-2 text-left press"
                  :class="selectedKey === plan.key ? 'border-primary' : 'border-transparent'"
                  :aria-pressed="selectedKey === plan.key"
                  @click="selectPlan(plan.key)"
                >
                  <span class="flex items-center justify-between">
                    <span class="flex min-w-0 items-center">
                      <span class="truncate text-body font-medium">
                        {{ t(plan.meta.nameKey) }}
                      </span>
                      <span
                        v-if="plan.meta.recommend"
                        class="ml-2 flex-none rounded-small bg-surface-muted px-2 py-0.5 text-small font-medium text-primary"
                      >
                        {{ t('emergencyRechargeC.badge.recommend') }}
                      </span>
                    </span>
                    <span
                      class="ml-2 flex-none text-xl"
                      :class="
                        selectedKey === plan.key
                          ? 'i-ph-check-circle-fill text-primary'
                          : 'i-ph-circle text-fill'
                      "
                      aria-hidden="true"
                    />
                  </span>
                  <span class="mt-1 block text-small text-text-secondary">
                    {{ t(plan.meta.periodKey) }}
                  </span>
                  <span class="mt-2 block text-title-compact font-semibold">
                    {{ t('emergencyRechargeC.grant', { n: plan.grant }) }}
                  </span>
                  <span class="mt-1 flex items-baseline">
                    <span class="text-title font-semibold text-primary tabular-nums">
                      {{ planPrice(plan) }}
                    </span>
                    <span
                      v-if="plan.meta.periodUnitKey"
                      class="ml-0.5 text-body font-normal text-text-secondary"
                    >
                      {{ t(plan.meta.periodUnitKey) }}
                    </span>
                  </span>
                  <span class="mt-1 flex items-center text-small text-text-secondary">
                    <span>{{ planPerCredit(plan.unitFen) }}</span>
                    <span
                      v-if="plan.key === 'yearly' && yearlySaveText"
                      class="ml-2 font-medium text-primary"
                    >
                      {{ t('emergencyRechargeC.yearlySave', { amount: yearlySaveText }) }}
                    </span>
                  </span>
                  <span class="mt-2 block space-y-0.5 text-small text-text-secondary">
                    <span
                      v-for="benefit in planBenefits[plan.key]"
                      :key="benefit"
                      class="flex items-center"
                    >
                      <span
                        class="mr-2 h-1 w-1 flex-none rounded-full bg-fill"
                        aria-hidden="true"
                      />
                      <span class="min-w-0">{{ t(benefit) }}</span>
                    </span>
                  </span>
                </button>
              </li>
            </ul>
          </section>

          <button
            type="button"
            class="mt-4 btn-primary"
            :disabled="!selected || payStep !== 'idle'"
            @click="openConfirm"
          >
            {{ t('emergencyRechargeC.cta') }}
          </button>

          <section class="mt-4 card">
            <h2 class="text-body font-medium">
              {{ t('emergencyRechargeC.compare.title') }}
            </h2>
            <p class="mt-1 text-small text-text-secondary">
              {{ t('emergencyRechargeC.compare.hint') }}
            </p>
            <ul class="mt-2 text-small">
              <li v-if="bareUnitFen !== null" class="mt-1 flex items-center justify-between">
                <span class="text-text-secondary">
                  {{ t('emergencyRechargeC.compare.bareLabel') }}
                </span>
                <span class="ml-3 tabular-nums text-text-secondary">
                  {{ planPerCredit(bareUnitFen) }}
                </span>
              </li>
              <li
                v-for="plan in planCards"
                :key="plan.key"
                class="mt-1 flex items-center justify-between"
              >
                <span class="text-text-secondary">{{ t(plan.meta.nameKey) }}</span>
                <span
                  class="ml-3 tabular-nums"
                  :class="plan.key === 'yearly' ? 'font-medium text-primary' : 'text-text-primary'"
                >
                  {{ planPerCredit(plan.unitFen) }}
                </span>
              </li>
            </ul>
          </section>

          <section class="mt-4">
            <button
              type="button"
              class="panel flex min-h-12 w-full items-center justify-between px-4 text-left text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
              :aria-expanded="recordsOpen"
              aria-controls="plan-c-records"
              @click="toggleRecords"
            >
              <span>
                {{
                  recordsOpen
                    ? t('emergencyRechargeC.records.collapse')
                    : t('emergencyRechargeC.records.toggle')
                }}
              </span>
              <span
                class="ml-2 flex-none text-xl text-text-secondary"
                :class="recordsOpen ? 'i-ph-caret-down' : 'i-ph-caret-right'"
                aria-hidden="true"
              />
            </button>

            <div v-if="recordsOpen" id="plan-c-records" class="panel mt-2 px-4">
              <h3 class="sr-only">{{ t('emergencyRechargeC.records.title') }}</h3>
              <p
                v-if="recordsState.status === 'pending'"
                class="py-4 text-center text-small text-text-secondary"
                role="status"
              >
                {{ t('translation.loading') }}
              </p>
              <div v-else-if="recordsState.status === 'error'" class="py-4 text-center">
                <p class="text-small text-danger">
                  {{ recordsState.error?.message || t('error.networkError') }}
                </p>
                <button
                  type="button"
                  class="press mt-2 rounded-small bg-primary px-4 py-2 text-small text-primary-text"
                  @click="reloadRecords()"
                >
                  {{ t('translation.retry') }}
                </button>
              </div>
              <p
                v-else-if="records.length === 0"
                class="py-4 text-center text-small text-text-secondary"
              >
                {{ t('emergencyRechargeC.records.empty') }}
              </p>
              <ul v-else class="py-1">
                <li
                  v-for="(record, index) in records"
                  :key="record.orderNo"
                  class="py-3"
                  :class="index === 0 ? '' : 'border-t border-surface-muted'"
                >
                  <div class="flex items-start justify-between">
                    <span
                      class="min-w-0 flex-1 break-words text-body font-medium"
                      :title="packageLabel(record.packageId, record.count)"
                    >
                      {{ packageLabel(record.packageId, record.count) }}
                    </span>
                    <span class="ml-3 flex-none text-body font-medium tabular-nums">
                      {{ formatAmount(record.priceFen, locale, t('device.notAvailable')) }}
                    </span>
                  </div>
                  <div
                    class="mt-1 flex items-center justify-between text-small text-text-secondary"
                  >
                    <span class="min-w-0 break-all" :title="record.orderNo">
                      {{ record.orderNo }}
                    </span>
                    <span class="ml-3 flex flex-none items-center">
                      <span class="tabular-nums">
                        {{ recordDateFormatter.format(record.createdAt) }}
                      </span>
                      <Tag
                        class="ml-2"
                        :label="t(RECORD_STATUS[record.status].labelKey)"
                        :tone="RECORD_STATUS[record.status].tone"
                      />
                    </span>
                  </div>
                </li>
              </ul>
            </div>
          </section>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="payStep === 'confirm' && selected"
      :title="t('emergencyRechargeC.confirm.title')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="payStep = 'idle'"
      @confirm="confirmOrder"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ t(selected.meta.nameKey) }}</p>
        <p class="mt-1 break-words text-small text-text-secondary">
          {{ t(selected.meta.periodKey) }}
        </p>
        <p class="mt-4 text-small text-text-secondary">
          {{ t('emergencyRechargeC.confirm.grantLabel') }}
        </p>
        <p class="mt-1 text-header font-semibold">
          {{ t('emergencyRechargeC.grant', { n: selected.grant }) }}
        </p>
        <p class="mt-3 text-small text-text-secondary">
          {{ t('emergencyRechargeC.confirm.priceLabel') }}
        </p>
        <p class="mt-1 text-title font-semibold text-primary tabular-nums">
          {{ planPrice(selected) }}
          <span
            v-if="selected.meta.periodUnitKey"
            class="text-body font-normal text-text-secondary"
          >
            {{ t(selected.meta.periodUnitKey) }}
          </span>
        </p>
        <p class="mt-4 text-small text-text-secondary">
          {{ t('emergencyRechargeC.confirm.demoNote') }}
        </p>
      </div>
    </BaseModal>

    <BaseModal
      v-if="payStep === 'paying' && confirmedPlan"
      :title="t('emergencyRechargeC.paying.title')"
      :dismissible="false"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ t(confirmedPlan.meta.nameKey) }}</p>
        <p class="mt-1 break-words text-small text-text-secondary">
          {{ t(confirmedPlan.meta.periodKey) }}
        </p>
      </div>
      <template #footer>
        <div class="space-y-3 text-center">
          <p class="flex items-center justify-center">
            <span
              class="i-ph-spinner h-6 w-6 animate-spin text-text-secondary"
              aria-hidden="true"
            />
          </p>
          <p class="text-small text-text-secondary">{{ t('emergencyRechargeC.paying.hint') }}</p>
        </div>
      </template>
    </BaseModal>

    <BaseModal
      v-if="payStep === 'success' && confirmedPlan"
      :title="t('emergencyRechargeC.success.title')"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium">{{ t(confirmedPlan.meta.nameKey) }}</p>
        <p class="mt-1 text-title font-semibold text-primary tabular-nums">
          {{ t('emergencyRechargeC.success.grant', { n: successGrant }) }}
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
