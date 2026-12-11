<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useNavigationContext } from '~/composables/useNavigationContext'
import { getSmartDevices, type SmartDevice } from '~/utils/translation-api'

const { t } = useI18n()
const router = useRouter()
const { withContext } = useNavigationContext()

const { state, refetch: reload } = useQuery({
  key: ['devices'],
  query: getSmartDevices,
})

function openDevice(device: SmartDevice): void {
  router.push({
    path: '/settings/friends',
    query: { name: device.nick },
    ...withContext({ accountId: device.userId }),
  })
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('settings.devices')" />

    <main class="p-4">
      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.length === 0"
        :empty-text="t('translation.emptyDevices')"
        @retry="reload()"
      >
        <ul class="space-y-3">
          <li v-for="device in state.data" :key="device.userId" class="card flex items-center">
            <button
              type="button"
              class="min-w-0 flex flex-1 items-center text-left"
              @click="openDevice(device)"
            >
              <Avatar :name="device.nick" :src="device.avatar" />
              <span class="min-w-0 ml-3 flex-1">
                <span class="block truncate text-body font-medium">{{ device.nick }}</span>
                <span class="mt-0.5 block truncate text-small text-text-secondary">
                  {{ device.product }} · IMEI {{ device.imei }}
                </span>
              </span>
              <span class="row-chevron" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </QueryState>
    </main>
  </div>
</template>
