<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, nextTick, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import FieldEditModal from '~/components/FieldEditModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { scrollToFirstError } from '~/composables/useFormValidation'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { usePageBack } from '~/composables/usePageBack'
import { useToast } from '~/composables/useToast'
import {
  createDeviceReminder,
  getDeviceReminders,
  reminderDaysFor,
  removeDeviceReminder,
  updateDeviceReminder,
  type ReminderRepeat,
} from '~/api/device'
import { reminderRepeatLabel } from '~/utils/reminder-repeat-label'

const RING_DURATIONS = [30, 60, 120, 180, 300, 600]
const REPEAT_COUNTS = [0, 1, 2, 3, 5, 10]
const REPEAT_INTERVALS = [1, 2, 3, 5, 10]
const REPEATS: ReminderRepeat[] = ['once', 'daily', 'weekdays', 'custom']
const DAY_KEYS = [
  'reminderDayMon',
  'reminderDayTue',
  'reminderDayWed',
  'reminderDayThu',
  'reminderDayFri',
  'reminderDaySat',
  'reminderDaySun',
] as const

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { goBack } = usePageBack()
const queryCache = useQueryCache()
const { showToast } = useToast()
const deviceId = computed(() => parseRouteParamId(route.params.id))
const reminderId = computed(() => parseRouteParamId(route.params.reminderId))
const isEdit = computed(() => reminderId.value != null)
const editingContent = shallowRef(false)
const contentDraft = shallowRef('')
const contentError = shallowRef('')
const customDaysError = shallowRef('')
const submitError = shallowRef('')
const removeError = shallowRef('')
const deleteConfirmation = shallowRef(false)

function currentTime(): string {
  const now = new Date()
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
}

const time = shallowRef(currentTime())

const timeLabel = computed(() => {
  const [hours, minutes] = time.value.split(':').map(Number)
  const hour12 = hours % 12 === 0 ? 12 : hours % 12
  const period = hours < 12 ? t('device.reminderAM') : t('device.reminderPM')
  return `${period} ${hour12}:${String(minutes).padStart(2, '0')}`
})

function onTimeInput(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.value === '') {
    input.value = time.value
    return
  }
  time.value = input.value
}
const content = shallowRef('')
const repeat = shallowRef<ReminderRepeat>('once')
const repeatDays = shallowRef<number[]>([])
const customDaysOpen = shallowRef(false)
const customDraft = shallowRef<number[]>([])
const ringDuration = shallowRef(30)
const repeatCount = shallowRef(3)
const repeatInterval = shallowRef(5)

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'reminders', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return getDeviceReminders(deviceId.value)
  },
})

watch(
  () => state.value.data,
  (reminders) => {
    if (!isEdit.value || !reminders) return
    const reminder = reminders.find((item) => item.reminderId === reminderId.value)
    if (!reminder) return
    time.value = reminder.time
    content.value = reminder.content
    repeat.value = reminder.repeat
    repeatDays.value = reminder.repeatDays
    ringDuration.value = reminder.ringDuration
    repeatCount.value = reminder.repeatCount
    repeatInterval.value = reminder.repeatInterval
  },
  { immediate: true },
)

const saveMutation = useMutation({
  mutation: () => {
    const payload = {
      time: time.value,
      content: content.value,
      repeat: repeat.value,
      repeatDays: reminderDaysFor(repeat.value, repeatDays.value),
      ringDuration: ringDuration.value,
      repeatCount: repeatCount.value,
      repeatInterval: repeatInterval.value,
    }
    if (isEdit.value) {
      if (deviceId.value == null || reminderId.value == null) {
        throw new Error(t('device.invalidReminder'))
      }
      return updateDeviceReminder(deviceId.value, reminderId.value, payload)
    }
    if (deviceId.value == null) throw new Error(t('device.invalidId'))
    return createDeviceReminder(deviceId.value, payload)
  },
})

const removeMutation = useMutation({
  mutation: () => {
    if (deviceId.value == null || reminderId.value == null) {
      throw new Error(t('device.invalidReminder'))
    }
    return removeDeviceReminder(deviceId.value, reminderId.value)
  },
})

async function save(): Promise<void> {
  if (saveMutation.isLoading.value) return
  if (content.value.trim().length === 0) {
    contentError.value = t('validation.required')
    await nextTick()
    scrollToFirstError()
    return
  }
  try {
    await saveMutation.mutateAsync()
    await queryCache.invalidateQueries({ key: ['device-management', 'reminders'] })
    showToast(t('device.reminderSaved'))
    goBack()
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : String(error)
  }
}

function askRemoveReminder(): void {
  removeError.value = ''
  deleteConfirmation.value = true
}

async function removeReminder(): Promise<void> {
  if (removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync()
    await queryCache.invalidateQueries({ key: ['device-management', 'reminders'] })
    showToast(t('device.reminderRemoved'))
    goBack()
  } catch (error) {
    removeError.value = error instanceof Error ? error.message : String(error)
  }
}

function repeatText(value: ReminderRepeat): string {
  return reminderRepeatLabel(t, value, repeatDays.value)
}

function repeatOptionText(value: ReminderRepeat): string {
  if (value === 'custom') return t('device.reminderCustom')
  return reminderRepeatLabel(t, value, [])
}

function toggleDraftDay(day: number): void {
  customDaysError.value = ''
  customDraft.value = customDraft.value.includes(day)
    ? customDraft.value.filter((item) => item !== day)
    : [...customDraft.value, day].sort((a, b) => a - b)
}

function confirmCustomDays(): void {
  if (customDraft.value.length === 0) {
    customDaysError.value = t('device.reminderCustomDaysRequired')
    return
  }
  repeat.value = 'custom'
  repeatDays.value = customDraft.value
  customDaysOpen.value = false
}

function durationLabel(seconds: number): string {
  if (seconds < 60) return t('device.reminderSeconds', { n: seconds })
  return t('device.reminderMinutes', { n: seconds / 60 })
}

function timesLabel(count: number): string {
  return t('device.reminderTimes', { n: count })
}

interface OptionRow {
  key: 'repeat' | 'ringDuration' | 'repeatCount' | 'repeatInterval'
  label: string
  options: Array<{ value: string | number; text: string }>
  current: () => string | number
  text: (value: string | number) => string
  choose: (value: string | number) => void
}

const repeatRow: OptionRow = {
  key: 'repeat',
  label: t('device.reminderRepeat'),
  options: REPEATS.map((value) => ({ value, text: repeatOptionText(value) })),
  current: () => repeat.value,
  text: repeatOptionText,
  choose: (value) => {
    const match = REPEATS.find((option) => option === value)
    if (match === undefined) return
    if (match === 'custom') {
      customDraft.value = [...repeatDays.value]
      customDaysError.value = ''
      customDaysOpen.value = true
      return
    }
    repeat.value = match
    repeatDays.value = reminderDaysFor(match, repeatDays.value)
  },
}

const ringRows: OptionRow[] = [
  {
    key: 'ringDuration',
    label: t('device.reminderRingDuration'),
    options: RING_DURATIONS.map((value) => ({ value, text: durationLabel(value) })),
    current: () => ringDuration.value,
    text: durationLabel,
    choose: (value) => {
      const match = RING_DURATIONS.find((option) => option === value)
      if (match !== undefined) ringDuration.value = match
    },
  },
  {
    key: 'repeatCount',
    label: t('device.reminderRepeatCount'),
    options: REPEAT_COUNTS.map((value) => ({ value, text: timesLabel(value) })),
    current: () => repeatCount.value,
    text: timesLabel,
    choose: (value) => {
      const match = REPEAT_COUNTS.find((option) => option === value)
      if (match !== undefined) repeatCount.value = match
    },
  },
  {
    key: 'repeatInterval',
    label: t('device.reminderRepeatInterval'),
    options: REPEAT_INTERVALS.map((value) => ({
      value,
      text: t('device.reminderMinutes', { n: value }),
    })),
    current: () => repeatInterval.value,
    text: (value) => t('device.reminderMinutes', { n: value }),
    choose: (value) => {
      const match = REPEAT_INTERVALS.find((option) => option === value)
      if (match !== undefined) repeatInterval.value = match
    },
  },
]

const contentRow = { key: 'content', label: t('device.reminderContent') } as const
type ContentRow = typeof contentRow
type FormRow = OptionRow | ContentRow

const formRows: FormRow[] = [repeatRow, contentRow, ...ringRows]

const activeRow = shallowRef<OptionRow | null>(null)

function rowText(row: FormRow): string {
  if (row.key === 'content') return content.value || t('device.notAvailable')
  if (row.key === 'repeat') return repeatText(repeat.value)
  const match = row.options.find((option) => option.value === row.current())
  return match ? match.text : t('device.notAvailable')
}

function openRow(row: FormRow): void {
  if (row.key === 'content') openContentEditor()
  else activeRow.value = row
}

function chooseOption(value: string | number): void {
  if (activeRow.value) activeRow.value.choose(value)
  activeRow.value = null
}

function openContentEditor(): void {
  contentDraft.value = content.value
  editingContent.value = true
}

function saveContent(value: string): void {
  content.value = value
  contentError.value = ''
  editingContent.value = false
}

const headerTitle = computed(() =>
  isEdit.value ? t('device.reminderEdit') : t('device.reminderNew'),
)
</script>

<template>
  <div class="page">
    <PageHeader :title="headerTitle">
      <template #action>
        <button
          type="button"
          class="absolute right-4 top-1/2 -translate-y-1/2 text-header font-medium text-primary disabled:opacity-50"
          :disabled="saveMutation.isLoading.value"
          @click="save"
        >
          {{ saveMutation.isLoading.value ? t('device.saving') : t('modal.ok') }}
        </button>
      </template>
    </PageHeader>

    <main class="p-4">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <FormFieldError :message="submitError" />

        <section class="card relative flex items-center justify-center py-6">
          <span class="text-title">{{ timeLabel }}</span>

          <input
            :value="time"
            type="time"
            :aria-label="t('device.reminderTime')"
            class="absolute inset-0 h-full w-full opacity-0"
            tabindex="-1"
            @input="onTimeInput"
          />
        </section>

        <div class="mt-4 space-y-3">
          <template v-for="row in formRows" :key="row.key">
            <button type="button" class="min-h-14 w-full nav-item" @click="openRow(row)">
              <span>{{ row.label }}</span>
              <span class="ml-3 min-w-0 flex items-center text-text-secondary">
                <span class="truncate">{{ rowText(row) }}</span>
                <span class="row-chevron" aria-hidden="true" />
              </span>
            </button>
            <FormFieldError v-if="row.key === 'content'" :message="contentError" />
          </template>
        </div>

        <button
          v-if="isEdit"
          type="button"
          class="mt-8 btn-danger"
          :disabled="removeMutation.isLoading.value"
          @click="askRemoveReminder"
        >
          {{ t('device.reminderDelete') }}
        </button>
      </QueryState>
    </main>

    <BaseModal
      v-if="activeRow"
      :title="activeRow.label"
      :cancel-text="t('modal.cancel')"
      @cancel="activeRow = null"
    >
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-surface-field text-text-primary"
            @click="activeRow = null"
          >
            {{ t('modal.cancel') }}
          </button>
        </div>
      </template>
      <div role="radiogroup" :aria-label="activeRow.label">
        <button
          v-for="option in activeRow.options"
          :key="option.value"
          type="button"
          role="radio"
          class="min-h-14 w-full flex items-center justify-between px-1 text-left"
          :aria-checked="option.value === activeRow?.current()"
          @click="chooseOption(option.value)"
        >
          <span class="text-body">{{ option.text }}</span>
          <span
            class="radio"
            :class="option.value === activeRow?.current() ? 'radio-on' : 'radio-off'"
            aria-hidden="true"
          />
        </button>
      </div>
    </BaseModal>

    <BaseModal
      v-if="customDaysOpen"
      :title="t('device.reminderCustomDays')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="customDaysOpen = false"
      @confirm="confirmCustomDays"
    >
      <div class="flex flex-wrap justify-center">
        <button
          v-for="(key, index) in DAY_KEYS"
          :key="key"
          type="button"
          class="chip mx-1 my-1"
          :class="customDraft.includes(index + 1) ? 'chip-selected' : 'chip-unselected'"
          :aria-pressed="customDraft.includes(index + 1)"
          @click="toggleDraftDay(index + 1)"
        >
          {{ t(`device.${key}`) }}
        </button>
      </div>
      <FormFieldError :message="customDaysError" />
    </BaseModal>

    <FieldEditModal
      v-if="editingContent"
      :title="t('device.reminderContentTitle')"
      :model-value="contentDraft"
      kind="description"
      :multiline="false"
      :placeholder="t('device.reminderContentPlaceholder')"
      @cancel="editingContent = false"
      @save="saveContent"
    />

    <BaseModal
      v-if="deleteConfirmation"
      :title="t('device.reminderDelete')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="deleteConfirmation = false"
      @confirm="removeReminder"
    >
      <p>{{ t('device.reminderDeleteConfirm') }}</p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
