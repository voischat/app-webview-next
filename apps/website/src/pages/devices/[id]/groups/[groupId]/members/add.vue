<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import {
  addGroupMembers,
  getDeviceFriends,
  getGroupMembers,
  type Friend,
  type GroupMember,
} from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

const PAGE_SIZE = 50
const SCROLL_THRESHOLD = 240

const route = useRoute()
const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const selectedIds = shallowRef<number[]>([])
const confirmationOpen = shallowRef(false)
const submitError = shallowRef('')
const visibleCount = shallowRef(PAGE_SIZE)

const deviceId = computed(() => parseRouteParamId(route.params.id))
const groupId = computed(() => parseRouteParamId(route.params.groupId))

async function load(): Promise<{
  friends: Friend[]
  members: GroupMember[]
}> {
  if (deviceId.value == null) throw new Error(t('error.description'))
  if (groupId.value == null) throw new Error(t('error.description'))
  const [friends, members] = await Promise.all([
    getDeviceFriends(deviceId.value),
    getGroupMembers(deviceId.value, groupId.value),
  ])
  return { friends, members }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'group', 'add-members', groupId.value],
  query: load,
})

const existingIds = computed(
  () => new Set((state.value.data?.members ?? []).map((member) => member.userId)),
)
const candidates = computed<Friend[]>(() => state.value.data?.friends ?? [])
const visibleCandidates = computed(() => candidates.value.slice(0, visibleCount.value))
watch(candidates, () => {
  visibleCount.value = PAGE_SIZE
})

function candidateName(candidate: Friend): string {
  return candidate.nick.trim() || candidate.userNum.trim() || '-'
}

function nearBottom(): boolean {
  const scrollHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body?.scrollHeight ?? 0,
  )
  return window.innerHeight + window.scrollY >= scrollHeight - SCROLL_THRESHOLD
}

function onScroll(): void {
  if (visibleCount.value >= candidates.value.length) return
  if (!nearBottom()) return
  visibleCount.value += PAGE_SIZE
}

useEventListener(window, 'scroll', onScroll, { passive: true })

const selectableIds = computed(() =>
  candidates.value
    .filter((candidate) => !existingIds.value.has(candidate.userId))
    .map((candidate) => candidate.userId),
)
const selectedCount = computed(() => selectedIds.value.length)
const allSelected = computed(
  () =>
    selectableIds.value.length > 0 &&
    selectableIds.value.every((id) => selectedIds.value.includes(id)),
)

const addMutation = useMutation({
  mutation: (memberIds: number[]) => {
    if (deviceId.value == null) throw new Error(t('error.description'))
    if (groupId.value == null) throw new Error(t('error.description'))
    return addGroupMembers(deviceId.value, groupId.value, memberIds)
  },
})

function isDisabled(candidate: Friend): boolean {
  return existingIds.value.has(candidate.userId)
}

function toggleCandidate(candidate: Friend): void {
  if (isDisabled(candidate)) return
  selectedIds.value = selectedIds.value.includes(candidate.userId)
    ? selectedIds.value.filter((id) => id !== candidate.userId)
    : [...selectedIds.value, candidate.userId]
}

function toggleAll(): void {
  selectedIds.value = allSelected.value ? [] : [...selectableIds.value]
}

function openConfirm(): void {
  submitError.value = ''
  confirmationOpen.value = true
}

async function submit(): Promise<void> {
  if (!selectedIds.value.length || addMutation.isLoading.value) return
  try {
    await addMutation.mutateAsync(selectedIds.value)
    confirmationOpen.value = false
    await queryCache.invalidateQueries({ key: ['device-management'] })
    showToast(t('device.membersAdded'))
    await router.push(`/devices/${deviceId.value}/groups/${groupId.value}`)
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
    <PageHeader :title="t('device.addMember')" />

    <main class="p-4 pb-40">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template v-if="state.data">
          <p v-if="candidates.length === 0" class="py-12 text-center text-body text-text-secondary">
            {{ t('device.noCandidates') }}
          </p>
          <div v-else class="panel">
            <button
              v-for="candidate in visibleCandidates"
              :key="candidate.userId"
              type="button"
              class="min-h-16 w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
              :disabled="isDisabled(candidate)"
              @click="toggleCandidate(candidate)"
            >
              <Avatar :name="candidateName(candidate)" :src="candidate.avatar" />
              <span class="min-w-0 ml-3 flex-1">
                <span class="block truncate text-body">{{ candidateName(candidate) }}</span>
                <span class="mt-0.5 block truncate text-small text-text-secondary">{{
                  candidate.userNum
                }}</span>
              </span>
              <span v-if="isDisabled(candidate)" class="ml-2 text-small text-text-secondary">
                {{ t('device.alreadyMember') }}
              </span>
              <span
                v-else
                class="radio ml-3"
                :class="selectedIds.includes(candidate.userId) ? 'radio-on' : 'radio-off'"
                aria-hidden="true"
              />
            </button>
          </div>
        </template>
      </QueryState>
    </main>

    <footer
      v-if="state.data && candidates.length > 0"
      class="fixed inset-x-0 bottom-0 bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-3"
    >
      <button
        type="button"
        class="flex w-full items-center py-2 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
        :disabled="selectableIds.length === 0"
        @click="toggleAll"
      >
        <span class="radio" :class="allSelected ? 'radio-on' : 'radio-off'" aria-hidden="true" />
        <span class="ml-2 text-body">{{ t('device.selectAll') }}</span>
      </button>

      <button
        type="button"
        class="btn-primary mt-2 w-full"
        :disabled="selectedCount === 0 || addMutation.isLoading.value"
        @click="openConfirm"
      >
        {{ addMutation.isLoading.value ? t('device.saving') : t('device.addMember') }}
      </button>
    </footer>

    <BaseModal
      v-if="confirmationOpen"
      :title="t('device.addMember')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="addMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!addMutation.isLoading.value"
      @cancel="confirmationOpen = false"
      @confirm="submit"
    >
      <p>{{ t('device.addMembersConfirm') }}</p>
      <FormFieldError :message="submitError" />
    </BaseModal>
  </div>
</template>
