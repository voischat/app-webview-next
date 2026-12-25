<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { getDeviceGroups, type Group } from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'groups', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceGroups(deviceId.value)
  },
})

const createdGroups = computed(() => state.value.data?.filter((group) => group.isCreator) ?? [])
const joinedGroups = computed(() => state.value.data?.filter((group) => !group.isCreator) ?? [])

function openGroup(group: Group): void {
  if (deviceId.value != null) router.push(`/devices/${deviceId.value}/groups/${group.groupId}`)
}

function displayGroupName(group: Group): string {
  return group.name.trim() || group.num.trim() || '-'
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.groups')" />
    <main class="p-4">
      <nav class="space-y-3" :aria-label="t('device.addGroup')">
        <router-link :to="`/devices/${deviceId}/groups/add`" class="min-h-12 nav-item">
          <span>{{ t('device.addFromContacts') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
        <router-link :to="`/devices/${deviceId}/groups/search`" class="min-h-12 nav-item">
          <span>{{ t('device.searchGroups') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
      </nav>

      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.length === 0"
        :empty-text="t('device.emptyGroups')"
        @retry="reload()"
      >
        <section class="mt-6">
          <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
            {{ t('device.createdGroups') }}
          </h2>
          <p
            v-if="createdGroups.length === 0"
            class="py-4 text-center text-2nd-body text-text-secondary"
          >
            {{ t('device.noMatchingGroups') }}
          </p>
          <ul v-else class="space-y-3">
            <li v-for="group in createdGroups" :key="`created-${group.groupId}`">
              <button
                type="button"
                class="card w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openGroup(group)"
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
                <span class="row-chevron" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>

        <section class="mt-8">
          <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
            {{ t('device.joinedGroups') }}
          </h2>
          <p
            v-if="joinedGroups.length === 0"
            class="py-4 text-center text-2nd-body text-text-secondary"
          >
            {{ t('device.noMatchingGroups') }}
          </p>
          <ul v-else class="space-y-3">
            <li v-for="group in joinedGroups" :key="`joined-${group.groupId}`">
              <button
                type="button"
                class="card w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openGroup(group)"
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
                <span class="row-chevron" aria-hidden="true" />
              </button>
            </li>
          </ul>
        </section>
      </QueryState>
    </main>
  </div>
</template>
