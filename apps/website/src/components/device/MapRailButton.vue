<script setup lang="ts">
import { RouterLink } from 'vue-router'

defineProps<{
  icon: string
  label: string
  ariaLabel?: string
  to?: string
  disabled?: boolean
}>()

const emit = defineEmits<{ click: [] }>()

const railButtonClass =
  'h-14 min-w-14 max-w-24 px-2 flex flex-col items-center justify-center rounded-xl bg-surface-elevated shadow-lg disabled:opacity-60 transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none'
const railLabelClass =
  'mt-0.5 min-w-0 max-w-full truncate text-center text-small leading-none text-text-primary'
</script>

<template>
  <RouterLink v-if="to" :to="to" :class="railButtonClass" :aria-label="ariaLabel ?? label">
    <span :class="[icon, 'text-2xl text-text-primary']" aria-hidden="true" />
    <span :class="railLabelClass">{{ label }}</span>
  </RouterLink>
  <button
    v-else
    type="button"
    :class="railButtonClass"
    :aria-label="ariaLabel ?? label"
    :disabled="disabled"
    @click="emit('click')"
  >
    <span :class="[icon, 'text-2xl text-text-primary']" aria-hidden="true" />
    <span :class="railLabelClass">{{ label }}</span>
  </button>
</template>
