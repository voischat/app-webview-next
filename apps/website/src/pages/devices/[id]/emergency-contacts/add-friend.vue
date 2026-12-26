<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import VirtualList from '~/components/VirtualList.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageBack } from '~/composables/usePageBack'
import { useToast } from '~/composables/useToast'
import { userErrorMessage } from '~/utils/user-error'
import {
  addEmergencyFriendContact,
  getAddableEmergencyContacts,
  type EmergencyContact,
} from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { goBack } = usePageBack()
const { showToast } = useToast()
const submitError = shallowRef('')
const deviceId = computed(() => parseRouteParamId(route.params.id))

async function load(): Promise<EmergencyContact[]> {
  if (deviceId.value == null) throw new Error(t('device.invalidId'))
  const list = await getAddableEmergencyContacts(deviceId.value)
  return list.contacts.filter((contact) => contact.type === 'friend')
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'emergency-add-friend', deviceId.value],
  query: load,
})

const keyword = shallowRef('')

function byName(left: EmergencyContact, right: EmergencyContact): number {
  return left.name.localeCompare(right.name, 'zh-Hans-CN')
}

const visibleContacts = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  const contacts = [...(state.value.data ?? [])].sort(byName)
  if (!query) return contacts
  return contacts.filter(
    (contact) =>
      contact.name.toLowerCase().includes(query) || contact.number.toLowerCase().includes(query),
  )
})

function applySearch(): void {
  keyword.value = keyword.value.trim()
}

const addMutation = useMutation({
  mutation: (friendId: number) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return addEmergencyFriendContact(deviceId.value, friendId)
  },
})

async function addFriend(friendId: number): Promise<void> {
  if (addMutation.isLoading.value) return
  submitError.value = ''
  try {
    await addMutation.mutateAsync(friendId)
    await queryCache.invalidateQueries({ key: ['device-management', 'emergency-contacts'] })
    showToast(t('device.emergencyContactAdded'))
    goBack()
  } catch (error) {
    const message = userErrorMessage(error instanceof Error ? error : null, t('error.networkError'))
    submitError.value = message === '不是好友' ? t('device.emergencyAddNotFriend') : message
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.emergencyPickFriend')" />

    <main class="p-4">
      <SearchField
        v-model="keyword"
        clearable
        :placeholder="t('device.contactSearchPlaceholder')"
        inputmode="search"
        autocomplete="off"
        @submit="applySearch"
      />

      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template v-if="state.data">
          <FormFieldError :message="submitError" />
          <template v-if="visibleContacts.length === 0">
            <p class="py-12 text-center text-2nd-body text-text-secondary">
              {{ keyword.trim() ? t('device.noUsersFound') : t('device.noCandidates') }}
            </p>
            <p v-if="!keyword.trim()" class="px-4 text-center text-small text-text-secondary">
              {{ t('device.emergencyNeedsDeviceFriend') }}
            </p>
          </template>
          <VirtualList
            v-else
            :items="visibleContacts"
            :item-height="72"
            as="ul"
            item-as="li"
            class="mt-4 overflow-hidden panel"
            :item-key="(c) => c.userId"
          >
            <template #default="{ item: contact }">
              <button
                type="button"
                class="min-h-16 h-full w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
                :disabled="addMutation.isLoading.value"
                @click="addFriend(contact.userId)"
              >
                <Avatar :name="contact.name" :src="contact.avatar" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="block truncate text-body" :title="contact.name">
                    {{ contact.name.trim() || contact.number }}
                  </span>
                  <span
                    class="mt-0.5 block break-words text-small text-text-secondary tabular-nums"
                  >
                    {{ contact.number }}
                  </span>
                </span>
              </button>
            </template>
          </VirtualList>
        </template>
      </QueryState>
    </main>
  </div>
</template>
