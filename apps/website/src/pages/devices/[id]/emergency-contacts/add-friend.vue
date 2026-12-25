<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { useEventListener } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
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
const PAGE_SIZE = 50
const SCROLL_THRESHOLD = 200
const visibleCount = shallowRef(PAGE_SIZE)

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
const shownContacts = computed(() => visibleContacts.value.slice(0, visibleCount.value))

function applySearch(): void {
  keyword.value = keyword.value.trim()
}

function loadMore(): void {
  if (visibleCount.value >= visibleContacts.value.length) return
  visibleCount.value += PAGE_SIZE
}

function onScroll(): void {
  const root = document.documentElement
  if (window.innerHeight + window.scrollY < root.scrollHeight - SCROLL_THRESHOLD) return
  loadMore()
}

watch(keyword, () => {
  visibleCount.value = PAGE_SIZE
})

useEventListener(window, 'scroll', onScroll, { passive: true })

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
          <ul v-else class="mt-4 overflow-hidden panel">
            <li v-for="contact in shownContacts" :key="contact.userId">
              <button
                type="button"
                class="min-h-16 w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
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
            </li>
          </ul>
        </template>
      </QueryState>
    </main>
  </div>
</template>
