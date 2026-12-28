<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FormFieldError from '~/components/FormFieldError.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { useToast } from '~/composables/useToast'
import type { Frequency } from '~/api/device'
import type { FrequencySettingConfig } from '~/utils/frequency-setting'
import { userErrorMessage } from '~/utils/user-error'

const props = defineProps<{
  deviceId: number | null
  config: FrequencySettingConfig
}>()

const { t } = useI18n({ useScope: 'global' })
const queryCache = useQueryCache()
const { showToast } = useToast()
const mode = shallowRef<Frequency>('off')
const submitError = shallowRef('')

const { state, refetch: reload } = useQuery({
  key: () => [...props.config.cacheKey, props.deviceId],
  query: () => {
    if (props.deviceId == null) throw new Error(t('device.invalidDevice'))
    return props.config.load(props.deviceId)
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
    return props.config.save(props.deviceId, value)
  },
})

async function choose(next: Frequency): Promise<void> {
  if (saving.value || next === mode.value) return
  submitError.value = ''
  const previous = mode.value
  mode.value = next
  try {
    await saveMode(next)
    await queryCache.invalidateQueries({ key: props.config.cacheKey })
    showToast(t(props.config.updatedKey))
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
      :aria-label="t(config.ariaLabelKey)"
    >
      <button
        v-for="option in config.options"
        :key="option.value"
        type="button"
        class="panel-row min-h-16 w-full text-left transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field disabled:opacity-60 motion-reduce:transition-none"
        :aria-checked="mode === option.value"
        role="radio"
        :disabled="saving"
        @click="choose(option.value)"
      >
        <span class="text-header">{{ t(option.labelKey) }}</span>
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
