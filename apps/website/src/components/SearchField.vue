<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { InputHTMLAttributes } from 'vue'
import { useTemplateRef } from 'vue'

defineProps<{
  /** Doubles as the field's accessible name. */
  placeholder: string
  clearable?: boolean
  disabled?: boolean
  name?: string
  inputmode?: InputHTMLAttributes['inputmode']
  autocomplete?: InputHTMLAttributes['autocomplete']
}>()

const emit = defineEmits<{
  /** Raised after the field has lost focus. */
  submit: []
}>()

const model = defineModel<string>({ required: true })
const { t } = useI18n({ useScope: 'global' })
const input = useTemplateRef<HTMLInputElement>('input')

/**
 * The WebView turns the IME's search key into Enter. Blurring the field is what
 * retracts that keyboard, so a field that only filters needs the submit as much
 * as one that queries.
 */
function onSubmit(): void {
  input.value?.blur()
  emit('submit')
}

function onSearchKeydown(event: KeyboardEvent): void {
  if (event.isComposing) event.preventDefault()
}
</script>

<template>
  <form class="flex items-center" @submit.prevent="onSubmit">
    <div class="relative min-w-0 flex-1">
      <span
        class="i-ph-magnifying-glass absolute left-4 top-1/2 -translate-y-1/2 text-lg text-text-secondary"
        aria-hidden="true"
      />
      <input
        ref="input"
        v-model="model"
        type="search"
        class="h-10 w-full text-ellipsis rounded-standard bg-surface-field pl-11 text-body text-text-primary outline-none opacity-75 transition-opacity placeholder:text-text-secondary focus:opacity-100 motion-reduce:transition-none"
        :class="clearable ? 'pr-11' : 'pr-4'"
        :placeholder="placeholder"
        :aria-label="placeholder"
        :name="name"
        :inputmode="inputmode"
        :autocomplete="autocomplete"
        :disabled="disabled"
        @keydown.enter="onSearchKeydown"
      />
      <button
        v-if="clearable && model"
        type="button"
        class="icon-button absolute right-2 top-1/2 h-9 w-9 -translate-y-1/2"
        :aria-label="t('device.clearSearch')"
        @click="model = ''"
      >
        <span class="i-ph-x" aria-hidden="true" />
      </button>
    </div>
    <button
      type="submit"
      class="ml-3 h-10 flex-none rounded-standard bg-primary px-4 text-header font-medium text-primary-text disabled:opacity-50"
      :disabled="disabled"
    >
      {{ t('device.search') }}
    </button>
  </form>
</template>
