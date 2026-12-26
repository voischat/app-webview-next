<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import SwipeActionsRow, { type SwipeAction } from '~/components/SwipeActionsRow.vue'
import { useListReveal } from '~/composables/useListReveal'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useToast } from '~/composables/useToast'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { getDeviceReminders, removeDeviceReminder, type DeviceReminder } from '~/api/device'
import { reminderRepeatLabel } from '~/utils/reminder-repeat-label'
import { userErrorMessage } from '~/utils/user-error'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const removing = shallowRef<DeviceReminder | null>(null)
const removeError = shallowRef('')

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'reminders', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceReminders(deviceId.value)
  },
})

const reminders = computed(() =>
  [...(state.value.data ?? [])].sort((a, b) => a.time.localeCompare(b.time)),
)

const { revealing, revealStyle } = useListReveal(() => reminders.value)

const removeMutation = useMutation({
  mutation: () => {
    const target = removing.value
    if (deviceId.value == null || target == null) throw new Error(t('device.invalidReminder'))
    return removeDeviceReminder(deviceId.value, target.reminderId)
  },
})

function openNew(): void {
  if (deviceId.value == null) return
  router.push(`/devices/${deviceId.value}/reminders/new`)
}

function openReminder(reminderId: number): void {
  if (deviceId.value == null) return
  router.push(`/devices/${deviceId.value}/reminders/${reminderId}`)
}

function reminderActions(reminder: DeviceReminder): SwipeAction[] {
  return [
    {
      icon: 'i-ph-trash-simple',
      label: t('device.reminderDelete'),
      tone: 'danger',
      disabled: removeMutation.isLoading.value,
      onSelect: () => askRemoveReminder(reminder),
    },
  ]
}

function askRemoveReminder(reminder: DeviceReminder): void {
  removeError.value = ''
  removing.value = reminder
}

async function removeReminder(): Promise<void> {
  if (!removing.value || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync()
    removing.value = null
    await queryCache.invalidateQueries({ key: ['device-management', 'reminders'] })
    showToast(t('device.reminderRemoved'))
  } catch (error) {
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.reminders')" />

    <main class="p-4 pb-28">
      <QueryState
        :status="state.status"
        :error="state.error"
        :empty="state.status === 'success' && reminders.length === 0"
        :empty-text="t('device.emptyReminders')"
        @retry="reload()"
      >
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <ul class="space-y-3" aria-hidden="true">
              <li v-for="row in 3" :key="row" class="card">
                <span class="flex h-8 items-center">
                  <span class="h-5 w-20 rounded-small bg-surface-muted" />
                </span>
                <span class="mt-1 flex h-6 items-center">
                  <span class="h-4 w-3/4 rounded-small bg-surface-muted" />
                </span>
                <span class="mt-1 flex h-5 items-center">
                  <span class="h-3 w-1/3 rounded-small bg-surface-muted" />
                </span>
              </li>
            </ul>
          </div>
        </template>
        <ul class="space-y-3" :class="{ 'list-reveal': revealing }">
          <li
            v-for="(reminder, index) in reminders"
            :key="reminder.reminderId"
            :style="revealStyle(index)"
          >
            <SwipeActionsRow class="rounded-standard" :actions="reminderActions(reminder)">
              <button
                type="button"
                class="card block h-full w-full text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none"
                @click="openReminder(reminder.reminderId)"
              >
                <span class="block text-title font-semibold">{{ reminder.time }}</span>
                <span class="mt-1 block truncate text-body">{{ reminder.content }}</span>
                <span class="mt-1 block truncate text-2nd-body text-text-secondary">
                  {{ reminderRepeatLabel(t, reminder.repeat, reminder.repeatDays) }}
                </span>
              </button>
            </SwipeActionsRow>
          </li>
        </ul>
      </QueryState>

      <button
        type="button"
        class="fixed bottom-8 left-1/2 -translate-x-1/2 fab"
        :aria-label="t('device.reminderNew')"
        @click="openNew"
      >
        <span class="i-ph-plus" aria-hidden="true" />
      </button>
    </main>

    <BaseModal
      v-if="removing"
      :title="t('device.reminderDelete')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="removing = null"
      @confirm="removeReminder"
    >
      <p>{{ t('device.reminderDeleteConfirm') }}</p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
