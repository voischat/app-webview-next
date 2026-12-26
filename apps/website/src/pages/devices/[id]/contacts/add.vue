<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, onUnmounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import AzIndexRail from '~/components/AzIndexRail.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageBack } from '~/composables/usePageBack'
import { useToast } from '~/composables/useToast'
import { MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import { userErrorMessage } from '~/utils/user-error'
import { getDeviceFriends, getFriends, inviteDeviceFriend, type Friend } from '~/api/device'
import { INITIALS, sortContactsByInitial, type ContactEntry, type Initial } from '~/utils/pinyin'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { goBack } = usePageBack()
const { showToast } = useToast()
const selectedIds = shallowRef<number[]>([])
const confirmationOpen = shallowRef(false)
const submitError = shallowRef('')
const keyword = shallowRef('')
const inviteMessage = shallowRef('')
const deviceId = computed(() => parseRouteParamId(route.params.id))

interface AddContactsData {
  friends: Friend[]
  contacts: Friend[]
}

async function load(): Promise<AddContactsData> {
  const id = deviceId.value
  if (id == null) throw new Error(t('device.invalidId'))
  const [friends, contacts] = await Promise.all([getFriends(), getDeviceFriends(id)])
  return { friends: friends.filter((friend) => friend.userId !== id), contacts }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'contact-add', deviceId.value],
  query: load,
})

const existingIds = computed(
  () => new Set((state.value.data?.contacts ?? []).map((contact) => contact.userId)),
)
const sortedFriends = computed(() =>
  sortContactsByInitial(state.value.data?.friends ?? [], (friend) => friend.nick),
)

const visibleFriends = computed(() => {
  const query = keyword.value.trim().toLowerCase()
  if (!query) return sortedFriends.value
  return sortedFriends.value.filter(
    ({ item }) =>
      item.nick.toLowerCase().includes(query) || item.userNum.toLowerCase().includes(query),
  )
})
const friendGroups = computed(() => {
  const groups: { initial: Initial; entries: ContactEntry<Friend>[] }[] = []
  for (const entry of visibleFriends.value) {
    const last = groups[groups.length - 1]
    if (last?.initial === entry.initial) last.entries.push(entry)
    else groups.push({ initial: entry.initial, entries: [entry] })
  }
  return groups
})

const RAIL_MIN_ROWS = 4
const presentInitials = computed(() => new Set(visibleFriends.value.map((entry) => entry.initial)))
const selectableFriends = computed(() =>
  visibleFriends.value
    .filter(({ item }) => !existingIds.value.has(item.userId))
    .map(({ item }) => item),
)

const highlightedId = shallowRef<number | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | undefined

function jumpTo(letter: string): void {
  const first = visibleFriends.value.find((entry) => entry.initial === letter)
  if (!first) return
  highlightedId.value = first.item.userId
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  document
    .querySelector<HTMLElement>(`[data-contact-initial="${letter}"]`)
    ?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' })
  clearTimeout(highlightTimer)
  highlightTimer = setTimeout(() => {
    highlightedId.value = null
  }, 1200)
}

function applySearch(): void {
  keyword.value = keyword.value.trim()
}

onUnmounted(() => {
  clearTimeout(highlightTimer)
})
const selectedCount = computed(() => selectedIds.value.length)
const allSelected = computed(
  () =>
    selectableFriends.value.length > 0 &&
    selectableFriends.value.every((friend) => selectedIds.value.includes(friend.userId)),
)

const inviteMutation = useMutation({
  mutation: async (input: { inviteeIds: number[]; detail: string }) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    for (const inviteeId of input.inviteeIds) {
      await inviteDeviceFriend(deviceId.value, inviteeId, input.detail)
    }
  },
})

function toggleFriend(friend: Friend): void {
  if (existingIds.value.has(friend.userId)) return
  selectedIds.value = selectedIds.value.includes(friend.userId)
    ? selectedIds.value.filter((id) => id !== friend.userId)
    : [...selectedIds.value, friend.userId]
}

function toggleAll(): void {
  selectedIds.value = allSelected.value
    ? []
    : selectableFriends.value.map((friend) => friend.userId)
}

function openConfirmation(): void {
  inviteMessage.value = t('device.inviteDefaultMessage')
  submitError.value = ''
  confirmationOpen.value = true
}

async function submit(): Promise<void> {
  if (selectedIds.value.length === 0 || inviteMutation.isLoading.value) return
  const detail = inviteMessage.value.trim() || t('device.inviteDefaultMessage')
  try {
    await inviteMutation.mutateAsync({ inviteeIds: [...selectedIds.value], detail })
    confirmationOpen.value = false
    await queryCache.invalidateQueries({ key: ['device-management', 'contacts'] })
    showToast(t('device.applicationSent'))
    goBack()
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
    <PageHeader :title="t('device.addFromFriends')" />

    <main class="p-4 pb-28">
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
          <button
            type="button"
            class="mt-2 min-h-12 w-full flex items-center justify-between px-4 py-3 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
            :aria-pressed="allSelected"
            :disabled="selectableFriends.length === 0"
            @click="toggleAll"
          >
            <span class="text-body">{{ t('device.selectAll') }}</span>
            <span
              class="radio"
              :class="allSelected ? 'radio-on' : 'radio-off'"
              aria-hidden="true"
            />
          </button>

          <p
            v-if="visibleFriends.length === 0"
            class="py-12 text-center text-body text-text-secondary"
          >
            {{ keyword.trim() ? t('device.noUsersFound') : t('device.noCandidates') }}
          </p>
          <div v-else class="mt-2 panel">
            <template v-for="group in friendGroups" :key="group.initial">
              <h2
                :data-contact-initial="group.initial"
                class="scroll-mt-16 px-4 pb-1 pt-4 text-small font-medium text-text-secondary"
              >
                {{ group.initial }}
              </h2>
              <button
                v-for="entry in group.entries"
                :key="entry.item.userId"
                type="button"
                :aria-pressed="selectedIds.includes(entry.item.userId)"
                class="min-h-16 w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
                :class="highlightedId === entry.item.userId ? 'bg-surface-selected' : ''"
                :disabled="existingIds.has(entry.item.userId)"
                @click="toggleFriend(entry.item)"
              >
                <Avatar :name="entry.item.nick" :src="entry.item.avatar" />
                <span class="ml-3 min-w-0 flex-1 break-words text-body" :title="entry.item.nick">
                  {{ entry.item.nick.trim() || entry.item.userNum }}
                </span>
                <span
                  v-if="existingIds.has(entry.item.userId)"
                  class="ml-2 text-small text-text-secondary"
                >
                  {{ t('device.alreadyContact') }}
                </span>
                <span
                  v-else
                  class="radio ml-3"
                  :class="selectedIds.includes(entry.item.userId) ? 'radio-on' : 'radio-off'"
                  aria-hidden="true"
                />
              </button>
            </template>
          </div>

          <AzIndexRail
            v-if="visibleFriends.length >= RAIL_MIN_ROWS"
            class="fixed right-4 top-[7.5rem] bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] z-10 max-h-[23.5rem]"
            :letters="INITIALS"
            :available="presentInitials"
            :label="t('device.azIndex')"
            @select="jumpTo"
          />
        </template>
      </QueryState>
    </main>

    <footer
      v-if="state.data"
      class="fixed inset-x-0 bottom-0 bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-3"
    >
      <button
        type="button"
        class="btn-primary"
        :disabled="selectedCount === 0 || inviteMutation.isLoading.value"
        @click="openConfirmation"
      >
        {{ t('device.confirmAddContacts', { count: selectedCount }, selectedCount) }}
      </button>
    </footer>

    <BaseModal
      v-if="confirmationOpen"
      :title="t('device.addContact')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="inviteMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!inviteMutation.isLoading.value"
      @cancel="confirmationOpen = false"
      @confirm="submit"
    >
      <p>{{ t('device.addContactsConfirm', { count: selectedCount }, selectedCount) }}</p>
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
