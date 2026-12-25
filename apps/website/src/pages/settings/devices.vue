<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useNavigationContext } from '~/composables/useNavigationContext'
import { getSmartDevices, type SmartDevice } from '~/api/translation'

const { t } = useI18n()
const router = useRouter()
const { withContext } = useNavigationContext()

const { state, refetch: reload } = useQuery({
  key: ['devices'],
  query: getSmartDevices,
})

function deviceName(device: SmartDevice): string {
  return (
    device.nick.trim() ||
    device.userNum.trim() ||
    device.product.trim() ||
    device.imei.trim() ||
    String(device.userId)
  )
}

function deviceSummary(device: SmartDevice): string {
  const product = device.product.trim()
  const imei = device.imei.trim()
  if (product && imei) return `${product} · IMEI ${imei}`
  if (product) return product
  if (imei) return `IMEI ${imei}`
  return ''
}

function openDevice(device: SmartDevice): void {
  router.push({
    path: '/settings/friends',
    query: { name: deviceName(device) },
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
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <div class="space-y-3" aria-hidden="true">
              <div v-for="row in 3" :key="row" class="card flex items-center">
                <span class="h-11 w-11 flex-none rounded-full bg-surface-muted" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="block h-6 w-1/2 rounded-small bg-surface-muted" />
                  <span class="mt-0.5 block h-4 w-3/4 rounded-small bg-surface-muted" />
                </span>
              </div>
            </div>
          </div>
        </template>

        <ul class="space-y-3">
          <li v-for="device in state.data" :key="device.userId" class="card flex items-center">
            <button
              type="button"
              class="min-w-0 flex flex-1 items-center text-left transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none"
              @click="openDevice(device)"
            >
              <Avatar :name="deviceName(device)" :src="device.avatar" />
              <span class="min-w-0 ml-3 flex-1">
                <span class="block truncate text-body font-medium" :title="deviceName(device)">
                  {{ deviceName(device) }}
                </span>
                <span
                  class="mt-0.5 block truncate text-small text-text-secondary"
                  :title="deviceSummary(device)"
                >
                  {{ deviceSummary(device) }}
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
