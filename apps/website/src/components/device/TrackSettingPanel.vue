<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormFieldError from '~/components/FormFieldError.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useToast } from '~/composables/useToast'
import { getDeviceTrackMode, setDeviceTrackMode, type TrackFrequency } from '~/api/device'
import { userErrorMessage } from '~/utils/user-error'

const props = defineProps<{
  deviceId: number | null
}>()

const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const frequency = shallowRef<TrackFrequency>('off')
const submitError = shallowRef('')

const options: Array<{ value: TrackFrequency; label: string }> = [
  { value: 'off', label: 'device.frequencyOff' },
  { value: 'low', label: 'device.frequencyLow' },
  { value: 'mid', label: 'device.frequencyMid' },
  { value: 'high', label: 'device.frequencyHigh' },
]

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'track-mode', props.deviceId],
  query: () => {
    if (props.deviceId == null) throw new Error(t('device.invalidDevice'))
    return getDeviceTrackMode(props.deviceId)
  },
})

watch(
  () => state.value.data,
  (value) => {
    if (value) frequency.value = value
  },
  { immediate: true },
)

const { mutateAsync: saveFrequency, isLoading: saving } = useMutation({
  mutation: (value: TrackFrequency) => {
    if (props.deviceId == null) throw new Error(t('device.invalidDevice'))
    return setDeviceTrackMode(props.deviceId, value)
  },
})

async function choose(next: TrackFrequency): Promise<void> {
  if (saving.value || next === frequency.value) return
  submitError.value = ''
  const previous = frequency.value
  frequency.value = next
  try {
    await saveFrequency(next)
    await queryCache.invalidateQueries({ key: ['device-management', 'device', 'track-mode'] })
    showToast(t('device.trackSettingUpdated'))
  } catch (error) {
    frequency.value = previous
    submitError.value = userErrorMessage(
      error instanceof Error ? error : null,
      t('error.networkError'),
    )
  }
}
</script>

<template>
  <QueryState :status="state.status" :error="state.error" @retry="reload()">
    <template #loading>
      <div role="status">
        <span class="sr-only">{{ t('translation.loading') }}</span>
        <div aria-hidden="true">
          <div class="panel overflow-hidden">
            <div v-for="row in 4" :key="row" class="panel-row min-h-16">
              <span class="h-5 w-28 rounded-small bg-surface-muted" />
              <span class="radio bg-surface-muted" />
            </div>
          </div>
          <div class="mt-2 min-h-4" />
        </div>
      </div>
    </template>
    <div
      v-if="state.data !== undefined"
      class="panel overflow-hidden"
      role="radiogroup"
      :aria-label="t('device.trackSetting')"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="panel-row min-h-16 w-full text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
        :aria-checked="frequency === option.value"
        role="radio"
        :disabled="saving"
        @click="choose(option.value)"
      >
        <span class="text-header">{{ t(option.label) }}</span>
        <span
          class="radio"
          :class="frequency === option.value ? 'radio-on' : 'radio-off'"
          aria-hidden="true"
        />
      </button>
    </div>
    <FormFieldError :message="submitError" />
  </QueryState>
</template>
