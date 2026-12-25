<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import JoinGroupModal from '~/components/device/JoinGroupModal.vue'
import PageHeader from '~/components/PageHeader.vue'
import SearchField from '~/components/SearchField.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { usePageBack } from '~/composables/usePageBack'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import { getDeviceGroups, getManagerGroups, joinDeviceGroup, type Group } from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

interface AddGroupsData {
  managerGroups: Group[]
  deviceGroups: Group[]
}

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { goBack } = usePageBack()
const queryCache = useQueryCache()
const { showToast } = useToast()
const keyword = shallowRef('')
const selected = shallowRef<Group | null>(null)
const appliedIds = shallowRef<Set<number>>(new Set())
const submitError = shallowRef('')

const deviceId = computed(() => parseRouteParamId(route.params.id))

async function load(): Promise<AddGroupsData> {
  if (deviceId.value == null) throw new Error(t('device.invalidId'))
  const [managerGroups, deviceGroups] = await Promise.all([
    getManagerGroups(),
    getDeviceGroups(deviceId.value),
  ])
  return { managerGroups, deviceGroups }
}

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'group-add', deviceId.value],
  query: load,
})

const directGroups = computed(() =>
  filterGroups((state.value.data?.managerGroups ?? []).filter((group) => !group.isAudit)),
)
const auditGroups = computed(() =>
  filterGroups((state.value.data?.managerGroups ?? []).filter((group) => group.isAudit)),
)

const { mutateAsync: joinGroup, isLoading: joining } = useMutation({
  mutation: (input: { groupId: number; detail: string }) => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return joinDeviceGroup(deviceId.value, input.groupId, input.detail || undefined)
  },
})

function filterGroups(groups: Group[]): Group[] {
  const value = keyword.value.trim().toLocaleLowerCase()
  if (!value) return groups
  return groups.filter(
    (group) =>
      group.name.toLocaleLowerCase().includes(value) ||
      group.num.toLocaleLowerCase().includes(value),
  )
}

function isJoined(groupId: number): boolean {
  return state.value.data?.deviceGroups.some((group) => group.groupId === groupId) ?? false
}

function displayGroupName(group: Group): string {
  return group.name.trim() || group.num.trim() || '-'
}

function isDisabled(groupId: number): boolean {
  return isJoined(groupId) || appliedIds.value.has(groupId)
}

function choose(group: Group): void {
  if (!isDisabled(group.groupId)) {
    submitError.value = ''
    selected.value = group
  }
}

async function confirmJoin(detail: string): Promise<void> {
  if (!selected.value || joining.value) return
  const group = selected.value
  try {
    await joinGroup({ groupId: group.groupId, detail })
    selected.value = null
    if (group.isAudit) {
      appliedIds.value = new Set([...appliedIds.value, group.groupId])
      showToast(t('device.applicationSent'))
      return
    }
    await Promise.all([
      queryCache.invalidateQueries({ key: ['device-management', 'groups'] }),
      queryCache.invalidateQueries({ key: ['device-management', 'group-add'] }),
    ])
    showToast(t('device.groupAdded'))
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
    <PageHeader :title="t('device.addFromContacts')" />
    <main class="p-4">
      <SearchField v-model="keyword" :placeholder="t('device.filterGroups')" />

      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.managerGroups.length === 0"
        :empty-text="t('device.emptyGroups')"
        @retry="reload()"
      >
        <section class="mt-6">
          <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
            {{ t('device.directJoinGroups') }}
          </h2>
          <p
            v-if="directGroups.length === 0"
            class="py-4 text-center text-2nd-body text-text-secondary"
          >
            {{ t('device.noMatchingGroups') }}
          </p>
          <ul v-else class="space-y-3">
            <li v-for="group in directGroups" :key="`direct-${group.groupId}`">
              <button
                type="button"
                class="card w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
                :disabled="isDisabled(group.groupId)"
                @click="choose(group)"
              >
                <Avatar :name="displayGroupName(group)" :src="group.avatar" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="block truncate text-body font-medium">{{
                    displayGroupName(group)
                  }}</span>
                  <span class="mt-0.5 block truncate text-small text-text-secondary">{{
                    group.num
                  }}</span>
                </span>
                <span
                  v-if="isJoined(group.groupId)"
                  class="ml-2 flex-none text-small text-text-secondary"
                >
                  {{ t('device.alreadyJoined') }}
                </span>
                <span
                  v-else-if="appliedIds.has(group.groupId)"
                  class="ml-2 flex-none text-small text-text-secondary"
                >
                  {{ t('device.pendingApproval') }}
                </span>
                <span v-else class="row-chevron" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>

        <section class="mt-8">
          <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
            {{ t('device.auditJoinGroups') }}
          </h2>
          <p
            v-if="auditGroups.length === 0"
            class="py-4 text-center text-2nd-body text-text-secondary"
          >
            {{ t('device.noMatchingGroups') }}
          </p>
          <ul v-else class="space-y-3">
            <li v-for="group in auditGroups" :key="`audit-${group.groupId}`">
              <button
                type="button"
                class="card w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-50 motion-reduce:transition-none"
                :disabled="isDisabled(group.groupId)"
                @click="choose(group)"
              >
                <Avatar :name="displayGroupName(group)" :src="group.avatar" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="block truncate text-body font-medium">{{
                    displayGroupName(group)
                  }}</span>
                  <span class="mt-0.5 block truncate text-small text-text-secondary">{{
                    group.num
                  }}</span>
                </span>
                <span
                  v-if="isJoined(group.groupId)"
                  class="ml-2 flex-none text-small text-text-secondary"
                >
                  {{ t('device.alreadyJoined') }}
                </span>
                <span
                  v-else-if="appliedIds.has(group.groupId)"
                  class="ml-2 flex-none text-small text-text-secondary"
                >
                  {{ t('device.pendingApproval') }}
                </span>
                <span v-else class="row-chevron" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>
      </QueryState>
    </main>

    <JoinGroupModal
      v-if="selected"
      :group-name="displayGroupName(selected)"
      :needs-audit="selected.isAudit"
      :loading="joining"
      :error="submitError"
      @cancel="selected = null"
      @confirm="confirmJoin"
    />
  </div>
</template>
