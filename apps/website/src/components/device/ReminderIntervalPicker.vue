<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{
  options: number[]
  disabled?: boolean
}>()

const model = defineModel<number>({ required: true })
const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <div
    class="rounded-standard bg-surface-elevated px-4 py-3"
    :class="{ 'opacity-50': disabled }"
    role="group"
    :aria-label="t('device.reminderRepeatInterval')"
  >
    <div class="flex items-center justify-between">
      <span class="text-body">{{ t('device.reminderRepeatInterval') }}</span>
      <span class="text-2nd-body text-text-secondary">
        {{ t('device.reminderMinutes', { n: model }) }}
      </span>
    </div>
    <div class="mt-3 flex">
      <button
        v-for="option in options"
        :key="option"
        type="button"
        class="mx-0.5 h-10 flex-1 rounded-standard text-2nd-body font-medium flex items-center justify-center press-tint"
        :class="model === option ? 'chip-selected' : 'chip-unselected'"
        :aria-pressed="model === option"
        :disabled="disabled"
        @click="model = option"
      >
        {{ option }}
      </button>
    </div>
  </div>
</template>
