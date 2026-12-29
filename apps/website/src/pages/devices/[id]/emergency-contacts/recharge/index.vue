<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { fetchMockEmergencyQuota, resetMockEmergencyQuota } from '~/api/emergency-quota'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const confirmingReset = shallowRef(false)

const { state: quotaState, refetch: reloadQuota } = useQuery({
  key: () => ['emergency-quota-mock', 'quota', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return fetchMockEmergencyQuota(deviceId.value)
  },
})

const plans = [
  { key: 'a', path: 'plan-a' },
  { key: 'b', path: 'plan-b' },
  { key: 'c', path: 'plan-c' },
  { key: 'd', path: 'plan-d' },
  { key: 'e', path: 'plan-e' },
  { key: 'f', path: 'plan-f' },
] as const

function openPlan(path: string): void {
  if (deviceId.value == null) return
  void router.push(`/devices/${deviceId.value}/emergency-contacts/recharge/${path}`)
}

const resetMutation = useMutation({
  mutation: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    resetMockEmergencyQuota(deviceId.value)
    return Promise.resolve()
  },
})

async function resetDemo(): Promise<void> {
  if (resetMutation.isLoading.value) return
  try {
    await resetMutation.mutateAsync()
    confirmingReset.value = false
    await queryCache.invalidateQueries({ key: ['emergency-quota-mock'] })
    showToast(t('emergencyRechargeDemo.resetDone'))
  } catch {
    confirmingReset.value = false
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('emergencyRechargeDemo.title')" />

    <main class="p-4">
      <QueryState :status="quotaState.status" :error="quotaState.error" @retry="reloadQuota()">
        <template v-if="quotaState.data">
          <p class="text-small text-text-secondary">
            {{ t('emergencyRechargeDemo.hint') }}
          </p>

          <section class="mt-3 card text-center">
            <p class="text-small text-text-secondary">
              {{ t('emergencyRechargeDemo.quota.remaining') }}
            </p>
            <p class="mt-1 text-title font-semibold text-primary tabular-nums">
              {{ quotaState.data.remaining }}
            </p>
            <div class="mt-3 flex text-left text-small">
              <div class="min-w-0 flex-1 rounded-small bg-surface-field px-3 py-2">
                <p class="text-text-secondary">{{ t('emergencyRechargeDemo.quota.purchased') }}</p>
                <p class="mt-0.5 font-medium tabular-nums">
                  {{ quotaState.data.totalPurchased }}
                </p>
              </div>
              <div class="ml-2 min-w-0 flex-1 rounded-small bg-surface-field px-3 py-2">
                <p class="text-text-secondary">{{ t('emergencyRechargeDemo.quota.used') }}</p>
                <p class="mt-0.5 font-medium tabular-nums">{{ quotaState.data.totalUsed }}</p>
              </div>
            </div>
          </section>

          <section class="mt-4">
            <h2 class="page-title">{{ t('emergencyRechargeDemo.plansTitle') }}</h2>
            <nav class="mt-2 panel" :aria-label="t('emergencyRechargeDemo.plansTitle')">
              <button
                v-for="plan in plans"
                :key="plan.key"
                type="button"
                class="min-h-16 w-full flex items-center justify-between px-4 py-3 text-left text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openPlan(plan.path)"
              >
                <span class="min-w-0">
                  <span class="block truncate font-medium">
                    {{ t(`emergencyRechargeDemo.plans.${plan.key}.name`) }}
                  </span>
                  <span class="mt-0.5 block text-small text-text-secondary">
                    {{ t(`emergencyRechargeDemo.plans.${plan.key}.pitch`) }}
                  </span>
                </span>
                <span class="row-chevron" aria-hidden="true" />
              </button>
            </nav>
          </section>

          <button
            type="button"
            class="mt-4 min-h-12 w-full rounded-standard bg-surface-elevated px-4 text-body text-text-secondary transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
            @click="confirmingReset = true"
          >
            {{ t('emergencyRechargeDemo.resetMock') }}
          </button>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirmingReset"
      :title="t('emergencyRechargeDemo.resetTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="confirmingReset = false"
      @confirm="resetDemo"
    >
      <p>{{ t('emergencyRechargeDemo.resetConfirm') }}</p>
    </BaseModal>
  </div>
</template>
