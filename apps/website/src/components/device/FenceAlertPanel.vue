<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormFieldError from '~/components/FormFieldError.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useToast } from '~/composables/useToast'
import { getDeviceFenceAlertMode, setDeviceFenceAlertMode, type Frequency } from '~/api/device'
import { FENCE_ALERT_LABELS, FENCE_ALERT_MODES } from '~/utils/fence-alert'
import { userErrorMessage } from '~/utils/user-error'

const props = defineProps<{
  deviceId: number | null
}>()

const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const mode = shallowRef<Frequency>('off')
const submitError = shallowRef('')

const options = FENCE_ALERT_MODES.map((value) => ({ value, label: FENCE_ALERT_LABELS[value] }))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'fence-mode', props.deviceId],
  query: () => {
    if (props.deviceId == null) throw new Error(t('device.invalidDevice'))
    return getDeviceFenceAlertMode(props.deviceId)
  },
})

watch(
  () => state.value.data,
  (value) => {
    if (value) mode.value = value
  },
  { immediate: true },
)

const { mutateAsync: saveMode, isLoading: saving } = useMutation({
  mutation: (value: Frequency) => {
    if (props.deviceId == null) throw new Error(t('device.invalidDevice'))
    return setDeviceFenceAlertMode(props.deviceId, value)
  },
})

async function choose(next: Frequency): Promise<void> {
  if (saving.value || next === mode.value) return
  submitError.value = ''
  const previous = mode.value
  mode.value = next
  try {
    await saveMode(next)
    await queryCache.invalidateQueries({ key: ['device-management', 'device', 'fence-mode'] })
    showToast(t('device.fenceAlertUpdated'))
  } catch (error) {
    mode.value = previous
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
      :aria-label="t('device.fenceAlertSetting')"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="panel-row min-h-16 w-full text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
        :aria-checked="mode === option.value"
        role="radio"
        :disabled="saving"
        @click="choose(option.value)"
      >
        <span class="text-header">{{ t(option.label) }}</span>
        <span
          class="radio"
          :class="mode === option.value ? 'radio-on' : 'radio-off'"
          aria-hidden="true"
        />
      </button>
    </div>
    <FormFieldError :message="submitError" />
  </QueryState>
</template>
