<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { useQuery } from '@pinia/colada'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { getGroupMembers, type GroupMember } from '~/api/device'

type MemberSection = 'admin' | 'member'

interface MemberSectionView {
  section: MemberSection
  members: GroupMember[]
  total: number
}

const SECTIONS: MemberSection[] = ['admin', 'member']
const PAGE_SIZE = 50
const SCROLL_THRESHOLD = 240

const route = useRoute()
const router = useRouter()
const { t } = useI18n({ useScope: 'global' })
const search = shallowRef('')
const visibleCount = shallowRef(PAGE_SIZE)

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
  let remaining = visibleCount.value
  return SECTIONS.map((section) => {
    const members = groupedMembers.value[section]
    const visible = members.slice(0, Math.max(remaining, 0))
    remaining -= visible.length
    return { section, members: visible, total: members.length }
  })
})

watch(filteredMembers, () => {
  visibleCount.value = PAGE_SIZE
})

function nearBottom(): boolean {
  const scrollHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body?.scrollHeight ?? 0,
  )
  return window.innerHeight + window.scrollY >= scrollHeight - SCROLL_THRESHOLD
}

function onScroll(): void {
  if (visibleCount.value >= filteredMembers.value.length) return
  if (!nearBottom()) return
  visibleCount.value += PAGE_SIZE
}

useEventListener(window, 'scroll', onScroll, { passive: true })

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
              <div class="overflow-hidden panel">
                <button
                  v-for="member in view.members"
                  :key="member.userId"
                  type="button"
                  class="min-h-16 w-full flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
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
              </div>
            </template>
          </section>
        </div>
      </QueryState>
    </main>
  </div>
</template>
