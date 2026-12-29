<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import Tag from '~/components/Tag.vue'
import ChannelPicker from '~/components/emergency-recharge/f/channel-picker.vue'
import PackageGrid from '~/components/emergency-recharge/f/package-grid.vue'
import QuotaMeter from '~/components/emergency-recharge/f/quota-meter.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import {
  fetchMockEmergencyQuota,
  fetchMockEmergencyRechargePackages,
  fetchMockEmergencyRechargeRecords,
  submitMockEmergencyRechargeOrder,
  type EmergencyRechargeChannel,
  type EmergencyRechargeInput,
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

const selectedId = shallowRef<string | null>('ecr-100')
const channel = shallowRef<EmergencyRechargeChannel>('wechat')
const confirming = shallowRef(false)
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

const packages = computed(() => packagesState.value.data ?? [])
const quota = computed(() => quotaState.value.data ?? null)
const records = computed(() => recordsState.value.data ?? [])
const selectedPackage = computed(
  () => packages.value.find((pkg) => pkg.id === selectedId.value) ?? null,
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

function reload(): void {
  if (packagesState.value.status === 'error') void reloadPackages()
  if (quotaState.value.status === 'error') void reloadQuota()
  if (recordsState.value.status === 'error') void reloadRecords()
}

const orderMutation = useMutation({
  mutation: (input: EmergencyRechargeInput) => submitMockEmergencyRechargeOrder(input),
})

const paying = computed(() => orderMutation.isLoading.value)
const confirmingPackage = computed(() =>
  confirming.value && !paying.value ? selectedPackage.value : null,
)

const ctaLabel = computed(() => {
  const pkg = selectedPackage.value
  if (!pkg) return t('emergencyRechargeF.page.cta')
  return `${t('emergencyRechargeF.page.cta')} ${formatAmount(pkg.priceFen, locale.value, t('device.notAvailable'))}`
})

function selectPackage(id: string): void {
  if (paying.value) return
  selectedId.value = id
}

function channelLabel(value: EmergencyRechargeChannel): string {
  return value === 'wechat'
    ? t('emergencyRechargeF.channel.wechat')
    : t('emergencyRechargeF.channel.alipay')
}

function statusLabel(status: EmergencyRechargeRecord['status']): string {
  return status === 'paid'
    ? t('emergencyRechargeF.page.statusPaid')
    : t('emergencyRechargeF.page.statusFailed')
}

function formatDate(createdAt: number): string {
  return dateFormatter.format(new Date(createdAt))
}

async function confirmPay(): Promise<void> {
  const pkg = confirmingPackage.value
  const id = deviceId.value
  if (!pkg || id == null || paying.value) return
  try {
    const record = await orderMutation.mutateAsync({
      deviceId: id,
      packageId: pkg.id,
      channel: channel.value,
    })
    confirming.value = false
    successRecord.value = record
  } catch (error) {
    confirming.value = false
    showToast(
      userErrorMessage(
        error instanceof Error ? error : null,
        t('emergencyRechargeF.page.payFailed'),
      ),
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
    <PageHeader :title="t('emergencyRechargeF.page.title')" />

    <main class="p-4">
      <QueryState :status="pageStatus" :error="pageError" @retry="reload()">
        <template v-if="quota">
          <section class="card">
            <h2 class="sr-only">{{ t('emergencyRechargeF.meter.title') }}</h2>
            <QuotaMeter :quota="quota" />
          </section>

          <section class="mt-3">
            <PackageGrid
              :packages="packages"
              :selected-id="selectedId"
              :locale="locale"
              @select="selectPackage"
            />
          </section>

          <section class="mt-3">
            <ChannelPicker v-model="channel" />
          </section>

          <button
            type="button"
            class="btn-primary mt-3"
            :disabled="!selectedPackage || paying"
            @click="confirming = true"
          >
            {{ ctaLabel }}
          </button>

          <section class="mt-6">
            <h2 class="page-title">{{ t('emergencyRechargeF.page.recordsTitle') }}</h2>
            <p
              v-if="records.length === 0"
              class="mt-2 card py-6 text-center text-body text-text-secondary"
            >
              {{ t('emergencyRechargeF.page.recordsEmpty') }}
            </p>
            <ul v-else class="mt-2 panel">
              <li
                v-for="record in records"
                :key="record.orderNo"
                class="flex items-center justify-between px-4 py-3"
              >
                <span class="min-w-0">
                  <span class="block text-body font-medium tabular-nums">
                    {{ t('emergencyRechargeF.grid.countLabel', { count: record.count }) }}
                    <span
                      v-if="record.bonusCount > 0"
                      class="ml-1 text-small font-normal text-text-secondary"
                    >
                      {{ t('emergencyRechargeF.grid.bonusTag', { count: record.bonusCount }) }}
                    </span>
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
      :title="t('emergencyRechargeF.page.confirmTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('emergencyRechargeF.page.payNow')"
      @cancel="confirming = false"
      @confirm="confirmPay"
    >
      <div class="text-center">
        <p class="break-words text-body font-medium tabular-nums">
          {{ t('emergencyRechargeF.grid.countLabel', { count: confirmingPackage.count }) }}
        </p>
        <p v-if="confirmingPackage.bonusCount > 0" class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeF.grid.bonusTag', { count: confirmingPackage.bonusCount }) }}
        </p>
        <p class="mt-4 text-small text-text-secondary">
          {{ t('emergencyRechargeF.page.confirmAmount') }}
        </p>
        <p class="mt-1 text-title font-semibold text-primary tabular-nums">
          {{ formatAmount(confirmingPackage.priceFen, locale, '') }}
        </p>
        <p class="mt-4 text-small text-text-secondary">
          {{ t('emergencyRechargeF.channel.title') }} · {{ channelLabel(channel) }}
        </p>
      </div>
    </BaseModal>

    <BaseModal v-if="paying" :title="t('emergencyRechargeF.page.payingTitle')" :dismissible="false">
      <div class="text-center">
        <span
          class="i-ph-spinner mx-auto block h-8 w-8 animate-spin text-text-secondary"
          aria-hidden="true"
        />
      </div>
      <template #footer>
        <p class="break-words text-center text-small text-text-secondary">
          {{ t('emergencyRechargeF.page.payingHint') }}
        </p>
      </template>
    </BaseModal>

    <BaseModal v-if="successRecord" :title="t('emergencyRechargeF.page.paySuccessTitle')">
      <div class="text-center">
        <p class="break-words text-body font-medium tabular-nums">
          {{ t('emergencyRechargeF.page.paySuccessCount', { count: successRecord.count }) }}
        </p>
        <p v-if="successRecord.bonusCount > 0" class="mt-1 text-small text-text-secondary">
          {{ t('emergencyRechargeF.grid.bonusTag', { count: successRecord.bonusCount }) }}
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
