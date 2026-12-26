<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import { useAccounts } from '~/composables/useAccounts'
import { useToast } from '~/composables/useToast'
import type { SavedAccount } from '~/auth/types'

type AccountStatus = 'switching' | 'current' | 'expired' | 'available'

interface AccountRow {
  saved: SavedAccount
  name: string
  detail: string
  status: AccountStatus
  removable: boolean
}

const props = defineProps<{ canAddAccount: boolean }>()

const { t } = useI18n({ useScope: 'global' })
const { accounts, sessions, currentKey, selectAccount, forgetAccount } = useAccounts()
const { showToast } = useToast()
const switchingAccount = shallowRef('')
const error = shallowRef('')
const removeTarget = shallowRef<SavedAccount | null>(null)

const reservedHeightClass = computed(() => {
  if (accounts.value.length) return ''
  return props.canAddAccount ? 'min-h-[10.5rem]' : 'min-h-[6.75rem]'
})

function accountName(saved: SavedAccount): string {
  return saved.nick || saved.account || saved.num
}

function accountDetail(saved: SavedAccount): string {
  return saved.num || saved.account || ''
}

function accountStatus(saved: SavedAccount): AccountStatus {
  if (switchingAccount.value === saved.key) return 'switching'
  if (currentKey.value === saved.key) return 'current'
  if (!saved.account && !sessions.value[saved.key]) return 'expired'
  return 'available'
}

const rows = computed<AccountRow[]>(() =>
  accounts.value.map((saved) => ({
    saved,
    name: accountName(saved),
    detail: accountDetail(saved),
    status: accountStatus(saved),
    removable: currentKey.value !== saved.key,
  })),
)

const removeTargetName = computed(() => (removeTarget.value ? accountName(removeTarget.value) : ''))

async function switchAccount(account: SavedAccount): Promise<void> {
  if (switchingAccount.value || currentKey.value === account.key) return
  switchingAccount.value = account.key
  error.value = ''
  try {
    await selectAccount(account)
  } catch (loginError) {
    error.value = loginError instanceof Error ? loginError.message : String(loginError)
  } finally {
    switchingAccount.value = ''
  }
}

function cancelRemove(): void {
  removeTarget.value = null
}

function confirmRemove(): void {
  const target = removeTarget.value
  if (!target) return
  forgetAccount(target.key)
  removeTarget.value = null
  showToast(t('login.accountRemoved'))
}
</script>

<template>
  <section
    class="mb-6 space-y-3"
    :class="reservedHeightClass"
    :aria-label="t('login.savedAccounts')"
  >
    <template v-if="accounts.length">
      <h2 class="text-2nd-body text-text-secondary">{{ t('login.savedAccounts') }}</h2>
      <ul class="space-y-2" :aria-busy="Boolean(switchingAccount)">
        <li v-for="row in rows" :key="row.saved.key" class="relative flex items-center">
          <button
            type="button"
            class="nav-item min-h-12 min-w-0 flex-1 disabled:opacity-60"
            :class="{ 'bg-surface-selected': currentKey === row.saved.key }"
            :aria-pressed="currentKey === row.saved.key"
            :disabled="Boolean(switchingAccount) || row.status === 'expired'"
            @click="switchAccount(row.saved)"
          >
            <Avatar :name="row.name" :src="row.saved.avatar" />
            <span class="ml-3 min-w-0 flex-1 text-left">
              <span class="block truncate" :title="row.name">{{ row.name }}</span>
              <span class="block truncate text-small text-text-secondary" :title="row.detail">
                {{ row.detail }}
                <span v-if="row.saved.bridge" class="ml-2">{{ t('login.appAccount') }}</span>
              </span>
            </span>
            <span
              class="relative ml-3 flex flex-none items-center justify-end whitespace-nowrap text-small"
            >
              <span
                class="invisible flex h-4 flex-none flex-col overflow-hidden"
                aria-hidden="true"
              >
                <span class="flex-none">{{ t('login.switching') }}</span>
                <span class="flex-none">{{ t('login.currentAccount') }}</span>
                <span class="flex-none">{{ t('login.sessionExpired') }}</span>
                <span class="i-ph-caret-right flex-none text-xl" />
              </span>
              <span
                v-if="row.status === 'switching'"
                class="absolute right-0 top-0 flex h-full items-center text-text-secondary"
              >
                {{ t('login.switching') }}
              </span>
              <span
                v-else-if="row.status === 'current'"
                class="absolute right-0 top-0 flex h-full items-center text-primary"
              >
                {{ t('login.currentAccount') }}
              </span>
              <span
                v-else-if="row.status === 'expired'"
                class="absolute right-0 top-0 flex h-full items-center text-text-secondary"
              >
                {{ t('login.sessionExpired') }}
              </span>
              <span
                v-else
                class="absolute right-0 top-0 flex h-full items-center"
                aria-hidden="true"
              >
                <span class="i-ph-caret-right text-xl text-text-secondary" />
              </span>
            </span>
          </button>
          <button
            v-if="row.removable && !switchingAccount"
            type="button"
            class="icon-button absolute right-9 top-1/2 h-10 w-10 -translate-y-1/2 focus-visible:ring-2 focus-visible:ring-primary/40"
            :aria-label="t('login.removeAccount')"
            @click="removeTarget = row.saved"
          >
            <span class="i-ph-trash text-xl" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <FormFieldError :message="error" class="break-words" />
    </template>
    <RouterLink v-if="canAddAccount" to="/login" class="btn-primary">
      {{ t('login.addAccount') }}
    </RouterLink>
    <BaseModal
      v-if="removeTarget"
      :title="t('login.removeAccountTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('login.removeAccount')"
      tone="danger"
      @cancel="cancelRemove"
      @confirm="confirmRemove"
    >
      <p>{{ t('login.removeAccountConfirm', { name: removeTargetName }) }}</p>
    </BaseModal>
  </section>
</template>
