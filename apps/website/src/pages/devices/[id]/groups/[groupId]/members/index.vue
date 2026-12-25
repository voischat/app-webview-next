<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import Avatar from '~/components/Avatar.vue'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import SwipeActionsRow, { type SwipeAction } from '~/components/SwipeActionsRow.vue'
import VirtualList from '~/components/VirtualList.vue'
import { getDeviceGroups, getGroupMembers, removeGroupMember, type GroupMember } from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

type MemberSection = 'admin' | 'member'

interface MemberSectionView {
  section: MemberSection
  members: GroupMember[]
  total: number
}

const SECTIONS: MemberSection[] = ['admin', 'member']

const route = useRoute()
const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const search = shallowRef('')
const removingMember = shallowRef<GroupMember | null>(null)
const removeError = shallowRef('')

const deviceId = computed(() => parseRouteParamId(route.params.id))
const groupId = computed(() => parseRouteParamId(route.params.groupId))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'group', 'members', groupId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    if (groupId.value == null) throw new Error(t('device.invalidGroup'))
    return getGroupMembers(deviceId.value, groupId.value)
  },
})

const { state: groupsState } = useQuery({
  key: () => ['device-management', 'groups', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceGroups(deviceId.value)
  },
})

const canManage = computed(() => {
  const group = (groupsState.value.data ?? []).find((item) => item.groupId === groupId.value)
  return (group?.isCreator ?? false) || (group?.isAdmin ?? false)
})

const removeMutation = useMutation({
  mutation: () => {
    const target = removingMember.value
    if (deviceId.value == null || groupId.value == null || target == null) {
      throw new Error(t('error.description'))
    }
    return removeGroupMember(deviceId.value, groupId.value, target.userId)
  },
})

const filteredMembers = computed(() => {
  const keyword = search.value.trim().toLocaleLowerCase()
  if (!keyword) return state.value.data ?? []
  return (state.value.data ?? []).filter((member) =>
    [member.nick, member.nickname, member.userNum].some((value) =>
      value.toLocaleLowerCase().includes(keyword),
    ),
  )
})

function displayName(member: GroupMember): string {
  return member.nickname.trim() || member.nick.trim() || member.userNum.trim() || '-'
}

function byDisplayName(left: GroupMember, right: GroupMember): number {
  return displayName(left).localeCompare(displayName(right), 'zh-Hans-CN')
}

const groupedMembers = computed<Record<MemberSection, GroupMember[]>>(() => ({
  admin: filteredMembers.value.filter((member) => member.isAdmin).sort(byDisplayName),
  member: filteredMembers.value.filter((member) => !member.isAdmin).sort(byDisplayName),
}))

const sections = computed<MemberSectionView[]>(() => {
  return SECTIONS.map((section) => {
    const members = groupedMembers.value[section]
    return { section, members, total: members.length }
  })
})

function memberActions(member: GroupMember): SwipeAction[] {
  if (!canManage.value || member.userId === deviceId.value) return []
  return [
    {
      icon: 'i-ph-trash-simple',
      label: t('device.removeMember'),
      tone: 'danger',
      disabled: removeMutation.isLoading.value,
      onSelect: () => openRemoveConfirm(member),
    },
  ]
}

function removalLabel(member: GroupMember): string {
  return member.nick.trim() || member.userNum.trim() || '-'
}

function openRemoveConfirm(member: GroupMember): void {
  removeError.value = ''
  removingMember.value = member
}

async function removeMember(): Promise<void> {
  if (!canManage.value || !removingMember.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync()
    removingMember.value = null
    showToast(t('device.memberRemoved'))
    await queryCache.invalidateQueries({ key: ['device-management'] })
  } catch (error) {
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

function openMember(member: GroupMember): void {
  router.push(`/devices/${deviceId.value}/groups/${groupId.value}/members/${member.userId}`)
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.members')" />
    <main class="p-4">
      <SearchField v-model="search" clearable :placeholder="t('device.searchMembers')" />

      <RouterLink
        :to="`/devices/${deviceId}/groups/${groupId}/members/add`"
        class="mt-4 min-h-12 w-full nav-item"
      >
        <span>{{ t('device.addMember') }}</span>
        <span class="row-chevron" aria-hidden="true" />
      </RouterLink>

      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.length === 0"
        :empty-text="t('device.emptyMembers')"
        @retry="reload()"
      >
        <div
          v-if="filteredMembers.length === 0"
          class="py-12 text-center text-body text-text-secondary"
        >
          {{ t('device.noMatchingMembers') }}
        </div>
        <div v-else class="mt-5 space-y-5">
          <section v-for="view in sections" :key="view.section">
            <template v-if="view.total > 0">
              <h2 class="mb-2 px-1 text-small font-medium text-text-secondary">
                {{ t(`device.roles.${view.section}`) }}
              </h2>
              <VirtualList
                :items="view.members"
                :item-height="72"
                as="div"
                item-as="div"
                class="overflow-hidden panel"
                :item-key="(m) => m.userId"
              >
                <template #default="{ item: member }">
                  <SwipeActionsRow :actions="memberActions(member)">
                    <button
                      type="button"
                      class="min-h-16 h-full w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                      @click="openMember(member)"
                    >
                      <Avatar :name="displayName(member)" :src="member.avatar" />
                      <span class="ml-3 min-w-0 flex-1">
                        <span class="block truncate text-body">{{ displayName(member) }}</span>
                        <span class="mt-0.5 block truncate text-small text-text-secondary">
                          {{ member.userNum }}
                        </span>
                      </span>
                      <span class="row-chevron" aria-hidden="true" />
                    </button>
                  </SwipeActionsRow>
                </template>
              </VirtualList>
            </template>
          </section>
        </div>
      </QueryState>
    </main>

    <BaseModal
      v-if="removingMember"
      :title="t('device.removeMember')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="removingMember = null"
      @confirm="removeMember"
    >
      <p class="break-words">
        {{ t('device.removeMemberConfirm', { name: removalLabel(removingMember) }) }}
      </p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
