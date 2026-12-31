<script setup lang="ts">
import { useMutation, useQuery } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { useToast } from '~/composables/useToast'
import { MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import { userErrorMessage } from '~/utils/user-error'
import { getDeviceFriends, inviteDeviceFriend, searchDeviceUsers, type Friend } from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const keyword = shallowRef('')
const searchedKeyword = shallowRef('')
const selected = shallowRef<Friend | null>(null)
const inviteMessage = shallowRef('')
const appliedIds = shallowRef<Set<number>>(new Set())
const submitError = shallowRef('')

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
  placeholderData: (previousData) => previousData,
})

const results = computed(() => state.value.data?.users ?? [])
const { accounts, currentKey } = useAccountRegistry()
const implicitContactIds = computed(() => {
  const ids = new Set((state.value.data?.contacts ?? []).map((contact) => contact.userId))
  if (deviceId.value != null) ids.add(deviceId.value)
  const selfId = accounts.value.find((account) => account.key === currentKey.value)?.userId
  if (selfId !== undefined) ids.add(selfId)
  return ids
})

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
  if (implicitContactIds.value.has(user.userId)) return 'added'
  if (appliedIds.value.has(user.userId)) return 'applied'
  return 'open'
}

function choose(user: Friend): void {
  if (rowState(user) !== 'open') return
  inviteMessage.value = t('device.inviteDefaultMessage')
  submitError.value = ''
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
    submitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.searchContacts')" />

    <main class="p-4">
      <SearchField
        v-model="keyword"
        clearable
        :placeholder="t('device.contactNumberPlaceholder')"
        inputmode="search"
        autocomplete="off"
        @submit="search"
      />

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
                <span class="block break-words text-body font-medium" :title="user.nick">
                  {{ user.nick.trim() || user.userNum }}
                </span>
                <span
                  class="mt-0.5 block break-words text-small text-text-secondary"
                  :title="user.userNum"
                >
                  {{ user.userNum }}
                </span>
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
                class="ml-2 h-9 flex-none rounded-button bg-primary px-3 text-small text-primary-text press"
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
      <p class="break-words">
        {{ t('device.addContactConfirm', { name: selected.nick.trim() || selected.userNum }) }}
      </p>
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
      <FormFieldError :message="submitError" />
    </BaseModal>
  </div>
</template>
