<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { useRouteQuery } from '@vueuse/router'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseModal from '~/components/BaseModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import {
  activateBluetoothCode,
  BLUETOOTH_ACTIVATED,
  BLUETOOTH_UNACTIVATED,
  getBluetoothCodeInfo,
  getOwnAccount,
  type BluetoothCodeInfo,
} from '~/api/bluetooth'

const { t } = useI18n({ useScope: 'global' })
const { showToast } = useToast()
const queryCache = useQueryCache()
const confirming = shallowRef(false)

const uuidQuery = useRouteQuery<string | null>('uuid')
const uuid = computed(() => uuidQuery.value ?? '')
const codeKey = computed(() => ['bluetooth-ai-translate', 'code', uuid.value])

const { state, refetch: reloadCode } = useQuery({
  key: codeKey,
  query: () => getBluetoothCodeInfo(uuid.value),
  enabled: () => uuid.value !== '',
})

const { state: accountState, refetch: reloadAccount } = useQuery({
  key: ['bluetooth-ai-translate', 'own-account'],
  query: getOwnAccount,
})

const info = computed(() => state.value.data ?? null)
const account = computed(() => accountState.value.data ?? null)
const activated = computed(() => info.value?.status === BLUETOOTH_ACTIVATED)
const unactivated = computed(() => info.value?.status === BLUETOOTH_UNACTIVATED)

const deadline = computed<string | null>(() => {
  const code = info.value
  if (!code) return null
  if (code.status === BLUETOOTH_UNACTIVATED) {
    return t('bluetoothAiTranslateActive.activateBefore', { date: code.activeBefore })
  }
  if (code.status === BLUETOOTH_ACTIVATED && code.activeUser) {
    return t('bluetoothAiTranslateActive.expiresOn', { date: code.activeUser.expiryDate })
  }
  return null
})

const viewStatus = computed<'pending' | 'error' | 'success'>(() => {
  if (!uuid.value) return 'error'
  if (state.value.status === 'error' || accountState.value.status === 'error') return 'error'
  if (accountState.value.status === 'pending') return 'pending'
  return state.value.status
})

const viewError = computed<Error | null>(() => {
  if (!uuid.value) return new Error(t('bluetoothAiTranslateActive.invalidUuid'))
  return state.value.error ?? accountState.value.error ?? null
})

const { mutateAsync: activate, isLoading: activating } = useMutation({
  mutation: () => activateBluetoothCode(uuid.value),
})

async function confirmActivation(): Promise<void> {
  if (activating.value) return
  try {
    const activatedInfo: BluetoothCodeInfo = await activate()
    queryCache.setQueryData(codeKey.value, activatedInfo)
    confirming.value = false
    showToast(t('bluetoothAiTranslateActive.activateSuccess'))
  } catch (error) {
    showToast(userErrorMessage(error instanceof Error ? error : null, t('error.networkError')), {
      type: 'error',
    })
  }
}

async function retry(): Promise<void> {
  await Promise.all([uuid.value ? reloadCode() : undefined, reloadAccount()])
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('bluetoothAiTranslateActive.title')" />

    <main class="p-4">
      <QueryState :status="viewStatus" :error="viewError" @retry="retry">
        <template v-if="info">
          <h2 class="px-1 section-title break-words">{{ info.name }}</h2>

          <div v-if="activated || unactivated" class="mt-4 panel px-4 py-3">
            <p
              class="text-header font-medium"
              :class="activated ? 'text-primary' : 'text-text-primary'"
            >
              {{
                t(
                  activated
                    ? 'bluetoothAiTranslateActive.activated'
                    : 'bluetoothAiTranslateActive.unactivated',
                )
              }}
            </p>
            <p v-if="deadline" class="mt-1 text-2nd-body text-text-secondary">{{ deadline }}</p>
          </div>

          <p v-else class="mt-4 px-1 text-body text-text-secondary" role="alert">
            {{ t('bluetoothAiTranslateActive.unknownStatus') }}
          </p>

          <template v-if="activated && info.activeUser">
            <p class="mt-6 px-1 text-2nd-body text-text-secondary">
              {{ t('bluetoothAiTranslateActive.boundAccount') }}
            </p>
            <dl class="mt-2 overflow-hidden panel">
              <div class="flex items-center justify-between px-4 py-3">
                <dt class="text-2nd-body text-text-secondary">
                  {{ t('bluetoothAiTranslateActive.number') }}
                </dt>
                <dd class="ml-4 min-w-0 text-right text-2nd-body break-words">
                  {{ info.activeUser.number }}
                </dd>
              </div>
              <div class="flex items-center justify-between px-4 py-3">
                <dt class="text-2nd-body text-text-secondary">
                  {{ t('bluetoothAiTranslateActive.nick') }}
                </dt>
                <dd
                  class="ml-4 min-w-0 truncate text-right text-2nd-body"
                  :title="info.activeUser.nick"
                >
                  {{ info.activeUser.nick }}
                </dd>
              </div>
            </dl>
          </template>

          <p class="mt-6 px-1 text-small text-text-secondary">
            {{ t('bluetoothAiTranslateActive.code') }}
          </p>
          <p class="mt-1 px-1 text-small break-words text-text-secondary">{{ info.uuid }}</p>

          <button
            v-if="unactivated"
            type="button"
            class="btn-primary mt-6"
            :disabled="activating"
            @click="confirming = true"
          >
            {{
              activating
                ? t('bluetoothAiTranslateActive.activating')
                : t('bluetoothAiTranslateActive.activate')
            }}
          </button>
        </template>
      </QueryState>
    </main>

    <BaseModal
      v-if="confirming"
      :title="t('bluetoothAiTranslateActive.confirmTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="activating ? t('bluetoothAiTranslateActive.activating') : t('modal.confirm')"
      :dismissible="!activating"
      tone="danger"
      @cancel="confirming = false"
      @confirm="confirmActivation"
    >
      <p class="text-2nd-body text-text-secondary">
        {{ t('bluetoothAiTranslateActive.confirmTarget') }}
      </p>

      <div class="mt-2 panel px-4 py-3">
        <p class="text-header font-medium break-words">
          {{ account?.nick ?? t('translation.loading') }}
        </p>
        <p class="mt-1 text-2nd-body text-text-secondary break-words">
          {{ t('bluetoothAiTranslateActive.number') }}
          {{ account?.num ?? t('translation.loading') }}
        </p>
      </div>

      <p class="mt-4 text-2nd-body text-danger">
        {{ t('bluetoothAiTranslateActive.confirmWarning') }}
      </p>
    </BaseModal>
  </div>
</template>
