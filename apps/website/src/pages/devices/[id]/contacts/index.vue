<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import VirtualList from '~/components/VirtualList.vue'
import { getDeviceFriends, type Friend } from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'contacts', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceFriends(deviceId.value)
  },
})

const contacts = computed(() =>
  [...(state.value.data ?? [])].sort((left, right) =>
    left.nick.localeCompare(right.nick, 'zh-Hans-CN'),
  ),
)

function openContact(contact: Friend): void {
  if (deviceId.value == null) return
  router.push(`/devices/${deviceId.value}/contacts/${contact.userId}`)
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.contacts')" />

    <main class="p-4 flex flex-col min-h-[calc(var(--app-height,100vh)-3.5rem)]">
      <nav class="panel" :aria-label="t('device.addContact')">
        <router-link
          :to="`/devices/${deviceId}/contacts/add`"
          class="min-h-15 flex items-center justify-between px-4 text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
        >
          <span>{{ t('device.addFromFriends') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
        <router-link
          :to="`/devices/${deviceId}/contacts/search`"
          class="min-h-15 flex items-center justify-between px-4 text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
        >
          <span>{{ t('device.searchContacts') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </router-link>
      </nav>

      <section class="mt-3 min-h-32 flex-1 card pt-2">
        <h2 class="text-2nd-body font-semibold text-text-secondary">
          {{ t('device.addedContacts') }}
        </h2>

        <p v-if="state.status === 'success' && contacts.length === 0" class="sr-only">
          {{ t('device.emptyContacts') }}
        </p>
        <QueryState :status="state.status" :error="state.error" @retry="reload()">
          <VirtualList
            v-if="contacts.length > 0"
            :items="contacts"
            :item-height="67.5"
            :gap="13.5"
            as="ul"
            item-as="li"
            class="mt-3"
            :item-key="(c) => c.userId"
          >
            <template #default="{ item: contact }">
              <button
                type="button"
                class="min-h-15 h-full w-full flex items-center text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openContact(contact)"
              >
                <Avatar :name="contact.nick" :src="contact.avatar" />
                <span
                  class="ml-3 min-w-0 flex-1 truncate text-body font-medium"
                  :title="contact.nick"
                >
                  {{ contact.nick.trim() || contact.userNum }}
                </span>
              </button>
            </template>
          </VirtualList>
        </QueryState>
      </section>
    </main>
  </div>
</template>
