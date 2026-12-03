<script setup lang="ts">
import { useMutation, useQuery } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import {
  getDeviceFriends,
  inviteDeviceFriend,
  searchDeviceUsers,
  type Friend,
} from '~/utils/device-api'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const keyword = shallowRef('')
const searchedKeyword = shallowRef('')
const selected = shallowRef<Friend | null>(null)
// Draft of the application message, refilled with the default each time the dialog opens.
const inviteMessage = shallowRef('')
/** Users whose friend application was sent from this page; approval state is page-local. */
const appliedIds = shallowRef<Set<number>>(new Set())

interface SearchData {
  users: Friend[]
  contacts: Friend[]
}

async function load(): Promise<SearchData> {
  if (deviceId.value == null) throw new Error(t('device.invalidId'))
  const [users, contacts] = await Promise.all([
    searchedKeyword.value
      ? searchDeviceUsers(deviceId.value, searchedKeyword.value)
      : Promise.resolve([]),
    getDeviceFriends(deviceId.value),
  ])
  return { users, contacts }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'contact-search', deviceId.value, searchedKeyword.value],
  query: load,
})

const results = computed(() => state.value.data?.users ?? [])
const existingIds = computed(
  () => new Set((state.value.data?.contacts ?? []).map((contact) => contact.userId)),
)

const inviteMutation = useMutation({
  mutation: (input: { inviteeId: number; detail: string }) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return inviteDeviceFriend(deviceId.value, input.inviteeId, input.detail)
  },
})

function search(): void {
  searchedKeyword.value = keyword.value.trim()
}

function rowState(user: Friend): 'added' | 'applied' | 'open' {
  if (existingIds.value.has(user.userId)) return 'added'
  if (appliedIds.value.has(user.userId)) return 'applied'
  return 'open'
}

function choose(user: Friend): void {
  if (rowState(user) !== 'open') return
  inviteMessage.value = t('device.inviteDefaultMessage')
  selected.value = user
}

async function confirmApply(): Promise<void> {
  if (!selected.value || inviteMutation.isLoading.value) return
  const user = selected.value
  try {
    await inviteMutation.mutateAsync({
      inviteeId: user.userId,
      detail: inviteMessage.value.trim() || t('device.inviteDefaultMessage'),
    })
    selected.value = null
    appliedIds.value = new Set([...appliedIds.value, user.userId])
    showToast(t('device.applicationSent'))
  } catch (error) {
    selected.value = null
    showToast(error instanceof Error ? error.message : String(error), { type: 'error' })
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.searchContacts')" size="compact" />

    <main class="p-4">
      <form class="flex items-center" @submit.prevent="search">
        <div class="relative min-w-0 flex-1">
          <span
            class="i-ph-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-lg text-text-secondary"
            aria-hidden="true"
          />
          <input
            v-model="keyword"
            type="search"
            class="w-full h-[38px] rounded-standard bg-surface-field py-0 pl-11 pr-4 text-body text-text-primary outline-none placeholder:text-text-secondary"
            :placeholder="t('device.contactNumberPlaceholder')"
            :aria-label="t('device.contactNumberPlaceholder')"
          />
        </div>
        <button
          type="submit"
          class="ml-3 h-[38px] flex-none rounded-standard bg-primary px-4 text-2nd-body font-medium text-primary-text"
        >
          {{ t('device.search') }}
        </button>
      </form>

      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="searchedKeyword.length > 0 && results.length === 0"
        :empty-text="t('device.noUsersFound')"
        @retry="reload()"
      >
        <p
          v-if="searchedKeyword.length === 0"
          class="py-12 text-center text-body text-text-secondary"
        >
          {{ t('device.enterContactNumber') }}
        </p>
        <ul v-else class="mt-6 space-y-3">
          <li v-for="user in results" :key="user.userId" class="card">
            <div class="flex items-center">
              <Avatar :name="user.nick" :src="user.avatar" />
              <span class="ml-3 min-w-0 flex-1">
                <span class="block truncate text-body font-medium">{{ user.nick }}</span>
                <span class="mt-0.5 block truncate text-small text-text-secondary">{{
                  user.userNum
                }}</span>
              </span>
              <span
                v-if="rowState(user) === 'added'"
                class="ml-2 flex-none text-small text-text-secondary"
              >
                {{ t('device.alreadyContact') }}
              </span>
              <span
                v-else-if="rowState(user) === 'applied'"
                class="ml-2 flex-none text-small text-text-secondary"
              >
                {{ t('device.inviteApplied') }}
              </span>
              <button
                v-else
                type="button"
                class="ml-2 h-9 flex-none rounded-button bg-primary px-3 text-small text-primary-text"
                @click="choose(user)"
              >
                {{ t('device.applyAdd') }}
              </button>
            </div>
          </li>
        </ul>
      </QueryState>
    </main>

    <BaseModal
      v-if="selected"
      :title="t('device.addContact')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="inviteMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!inviteMutation.isLoading.value"
      @cancel="selected = null"
      @confirm="confirmApply"
    >
      <p>{{ t('device.addContactConfirm', { name: selected.nick }) }}</p>
      <label class="mt-3 block text-body">
        {{ t('device.inviteReason') }}
        <textarea
          v-model="inviteMessage"
          class="input-field mt-2 min-h-24"
          :maxlength="MAX_DESCRIPTION_LENGTH"
          :placeholder="t('device.inviteReasonPlaceholder')"
          :aria-label="t('device.inviteReason')"
          :disabled="inviteMutation.isLoading.value"
          rows="3"
        />
      </label>
    </BaseModal>
  </div>
</template>
