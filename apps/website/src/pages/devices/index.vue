<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRouter } from 'vue-router'
import DeviceListItem from '~/components/DeviceListItem.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useListReveal } from '~/composables/useListReveal'
import { getConnectedDevices, type Device } from '~/api/device'

const { t } = useI18n({ useScope: 'global' })
const router = useRouter()
const showAddDevice = import.meta.env.DEV

const { state, refetch: reload } = useQuery({
  key: ['device-management', 'devices'],
  query: getConnectedDevices,
})

const { revealing, revealStyle } = useListReveal(() => state.value.data ?? [])

function openDevice(device: Device): void {
  router.push(`/devices/${device.userId}`)
}

function openRechargeDevices(): void {
  router.push('/devices/recharge')
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.title')">
      <template #action>
        <button
          type="button"
          class="h-11 flex min-w-0 items-center text-body font-medium text-primary press focus-visible:ring-2 focus-visible:ring-primary/40"
          @click="openRechargeDevices"
        >
          <span class="truncate">{{ t('device.rechargeDevices') }}</span>
        </button>
      </template>
    </PageHeader>

    <main class="p-4">
      <template v-if="showAddDevice">
        <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
          {{ t('device.addDevice') }}
        </h2>
        <RouterLink to="/devices/bind" class="mb-6 min-h-12 nav-item">
          <span class="flex-1">{{ t('device.bindEntry') }}</span>
          <span class="row-chevron" aria-hidden="true" />
        </RouterLink>
      </template>

      <h2 class="mb-3 text-2nd-body font-semibold text-text-secondary">
        {{ t('device.connectedDevices') }}
      </h2>
      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.data?.length === 0"
        :empty-text="t('device.emptyDevices')"
        @retry="reload()"
      >
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <ul class="space-y-3" aria-hidden="true">
              <li
                v-for="n in 3"
                :key="n"
                class="rounded-standard bg-surface-elevated p-4 flex items-center"
              >
                <span class="h-11 w-11 flex-none rounded-full bg-surface-muted" />
                <span class="ml-3 min-w-0 flex-1">
                  <span class="flex h-6 items-center">
                    <span class="h-4 w-1/2 rounded-small bg-surface-muted" />
                  </span>
                  <span class="mt-1 flex h-6 items-center">
                    <span class="h-4 w-1/3 rounded-small bg-surface-muted" />
                  </span>
                </span>
              </li>
            </ul>
          </div>
        </template>
        <ul class="space-y-3" :class="{ 'list-reveal': revealing }">
          <DeviceListItem
            v-for="(device, index) in state.data"
            :key="device.userId"
            :style="revealStyle(index)"
            :name="device.nick"
            :user-num="device.userNum"
            :avatar="device.avatar"
            :product="device.product"
            :online="device.online"
            :battery="device.battery"
            @click="openDevice(device)"
          />
        </ul>
      </QueryState>
    </main>
  </div>
</template>
