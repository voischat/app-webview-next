<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, onUnmounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import Avatar from '~/components/Avatar.vue'
import AzIndexRail from '~/components/AzIndexRail.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageBack } from '~/composables/usePageBack'
import { useToast } from '~/composables/useToast'
import { MAX_DESCRIPTION_LENGTH } from '~/utils/field-schema'
import { getDeviceFriends, getFriends, inviteDeviceFriend, type Friend } from '~/utils/device-api'
import { INITIALS, sortContactsByInitial, type ContactEntry, type Initial } from '~/utils/pinyin'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { goBack } = usePageBack()
const { showToast } = useToast()
const selectedIds = shallowRef<number[]>([])
const confirmationOpen = shallowRef(false)
// Filter over the picked friends; the address book itself is small enough to filter locally.
const keyword = shallowRef('')
// Draft of the application message; refilled with the default each time the dialog opens.
const inviteMessage = shallowRef('')
const deviceId = computed(() => parseRouteParamId(route.params.id))

interface AddContactsData {
  friends: Friend[]
  contacts: Friend[]
}

async function load(): Promise<AddContactsData> {
  if (deviceId.value == null) throw new Error(t('device.invalidId'))
  const [friends, contacts] = await Promise.all([getFriends(), getDeviceFriends(deviceId.value)])
  return { friends, contacts }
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
/** Consecutive rows share an initial; the sort already puts `#` first. */
const friendGroups = computed(() => {
  const groups: { initial: Initial; entries: ContactEntry<Friend>[] }[] = []
  for (const entry of visibleFriends.value) {
    const last = groups[groups.length - 1]
    if (last?.initial === entry.initial) last.entries.push(entry)
    else groups.push({ initial: entry.initial, entries: [entry] })
  }
  return groups
})

/** Below four rows the fixed rail would be taller than the list. */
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
  document
    .querySelector<HTMLElement>(`[data-contact-initial="${letter}"]`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  clearTimeout(highlightTimer)
  highlightTimer = setTimeout(() => {
    highlightedId.value = null
  }, 1200)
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
    // One application per picked friend, sent sequentially in list order.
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
    confirmationOpen.value = false
    showToast(error instanceof Error ? error.message : String(error), { type: 'error' })
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.addFromFriends')" size="compact" />

    <main class="p-4 pb-28">
      <form class="flex items-center" @submit.prevent>
        <div class="relative min-w-0 flex-1">
          <span
            class="i-ph-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-lg text-text-secondary"
            aria-hidden="true"
          />
          <input
            v-model="keyword"
            type="search"
            class="w-full h-[38px] rounded-standard bg-surface-field py-0 pl-11 pr-4 text-body text-text-primary outline-none placeholder:text-text-secondary"
            :placeholder="t('device.contactSearchPlaceholder')"
            :aria-label="t('device.contactSearchPlaceholder')"
          />
        </div>
        <button
          type="submit"
          class="ml-3 h-[38px] flex-none rounded-standard bg-primary px-4 text-2nd-body font-medium text-primary-text"
        >
          {{ t('device.search') }}
        </button>
      </form>

      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template v-if="state.data">
          <button
            type="button"
            class="mt-2 min-h-12 w-full flex items-center justify-between px-4 py-3 text-left"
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
                class="min-h-16 w-full flex items-center px-4 text-left disabled:opacity-50"
                :class="highlightedId === entry.item.userId ? 'bg-surface-selected' : ''"
                :disabled="existingIds.has(entry.item.userId)"
                @click="toggleFriend(entry.item)"
              >
                <Avatar :name="entry.item.nick" :src="entry.item.avatar" />
                <span class="ml-3 min-w-0 flex-1 truncate text-body">{{ entry.item.nick }}</span>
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
          <!-- Fixed between the search field (ends 110) and the CTA (starts 518). -->
          <AzIndexRail
            v-if="visibleFriends.length >= RAIL_MIN_ROWS"
            class="fixed right-4 top-[118px] z-10 h-[376px]"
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
        {{ t('device.confirmAddContacts', { count: selectedCount }) }}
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
      <p>{{ t('device.addContactsConfirm', { count: selectedCount }) }}</p>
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
