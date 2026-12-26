<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { computed, nextTick, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import ReminderTimeWheel from '~/components/device/ReminderTimeWheel.vue'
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
import { userErrorMessage } from '~/utils/user-error'

const RING_DURATIONS = [30, 60, 120, 180, 300, 600]
const REPEAT_COUNTS = [0, 1, 2, 3, 5, 10]
const REPEAT_INTERVALS = [1, 2, 3, 5, 10]
const REPEATS: ReminderRepeat[] = ['once', 'daily', 'weekdays', 'custom', 'monthly']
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
const content = shallowRef('')
const repeat = shallowRef<ReminderRepeat>('once')
const repeatDays = shallowRef<number[]>([])
const customDaysOpen = shallowRef(false)
const customDraft = shallowRef<number[]>([])
const monthlyDaysOpen = shallowRef(false)
const monthlyDraft = shallowRef<number[]>([])
const monthlyDaysError = shallowRef('')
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
  submitError.value = ''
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
    submitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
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
    removeError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}

function repeatText(value: ReminderRepeat): string {
  return reminderRepeatLabel(t, value, repeatDays.value)
}

function repeatOptionText(value: ReminderRepeat): string {
  if (value === 'monthly') return t('device.reminderMonthlyOption')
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

function toggleMonthlyDay(day: number): void {
  monthlyDaysError.value = ''
  monthlyDraft.value = monthlyDraft.value.includes(day)
    ? monthlyDraft.value.filter((item) => item !== day)
    : [...monthlyDraft.value, day].sort((a, b) => a - b)
}

function confirmMonthlyDays(): void {
  if (monthlyDraft.value.length === 0) {
    monthlyDaysError.value = t('device.reminderCustomDaysRequired')
    return
  }
  repeat.value = 'monthly'
  repeatDays.value = [...monthlyDraft.value].sort((a, b) => a - b)
  monthlyDaysOpen.value = false
}

function durationLabel(seconds: number): string {
  if (seconds < 60) return t('device.reminderSeconds', { n: seconds })
  return t('device.reminderMinutes', { n: seconds / 60 })
}

function timesLabel(count: number): string {
  if (count === 0) return t('device.reminderOnce')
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
    if (match === 'monthly') {
      monthlyDraft.value = repeatDays.value
        .filter((day) => day >= 1 && day <= 31)
        .sort((a, b) => a - b)
      monthlyDaysError.value = ''
      monthlyDaysOpen.value = true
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

function isRowDisabled(row: FormRow): boolean {
  return row.key === 'repeatInterval' && repeatCount.value < 2
}

function openRow(row: FormRow): void {
  if (row.key === 'content') openContentEditor()
  else if (!isRowDisabled(row)) activeRow.value = row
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
          class="min-w-[4.5rem] whitespace-nowrap text-right text-header font-medium text-primary press disabled:opacity-50"
          :disabled="saveMutation.isLoading.value"
          @click="save"
        >
          {{ saveMutation.isLoading.value ? t('device.saving') : t('modal.ok') }}
        </button>
      </template>
    </PageHeader>

    <main class="p-4">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <template #loading>
          <div role="status">
            <span class="sr-only">{{ t('translation.loading') }}</span>
            <div aria-hidden="true">
              <div class="mt-2 min-h-4" />
              <div class="card reminder-time-card h-[220px] flex items-center justify-center">
                <div class="flex items-center space-x-6">
                  <span class="h-6 w-14 rounded-small bg-surface-muted" />
                  <span class="h-6 w-10 rounded-small bg-surface-muted" />
                  <span class="h-6 w-10 rounded-small bg-surface-muted" />
                </div>
              </div>
              <div class="mt-4 space-y-3">
                <div v-for="row in 5" :key="row" class="nav-item min-h-14">
                  <span class="h-5 w-24 rounded-small bg-surface-muted" />
                  <span class="h-4 w-20 rounded-small bg-surface-muted" />
                </div>
              </div>
            </div>
          </div>
        </template>
        <FormFieldError :message="submitError" />

        <section class="card reminder-time-card flex items-center justify-center">
          <ReminderTimeWheel v-model="time" />
        </section>

        <div class="mt-4 space-y-3">
          <template v-for="row in formRows" :key="row.key">
            <button
              type="button"
              class="min-h-14 w-full panel-row rounded-standard bg-surface-elevated text-body press-tint active:bg-surface-field disabled:opacity-50"
              :disabled="isRowDisabled(row)"
              @click="openRow(row)"
            >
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
          class="min-h-14 w-full flex items-center justify-between rounded-standard px-1 text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-muted motion-reduce:transition-none"
          :aria-checked="option.value === activeRow?.current()"
          @click="chooseOption(option.value)"
        >
          <span class="text-body">{{ option.text }}</span>
          <span
            class="radio transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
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

    <BaseModal
      v-if="monthlyDaysOpen"
      :title="t('device.reminderCustomDays')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="monthlyDaysOpen = false"
      @confirm="confirmMonthlyDays"
    >
      <div class="flex flex-wrap justify-center">
        <button
          v-for="day in 31"
          :key="day"
          type="button"
          class="chip mx-1 my-1"
          :class="monthlyDraft.includes(day) ? 'chip-selected' : 'chip-unselected'"
          :aria-pressed="monthlyDraft.includes(day)"
          @click="toggleMonthlyDay(day)"
        >
          {{ day }}
        </button>
      </div>
      <FormFieldError :message="monthlyDaysError" />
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

<style scoped>
.reminder-time-card {
  padding-top: 0;
  padding-bottom: 0;
}
</style>
