<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  modelValue: number
  min: number
  max: number
  step: number
  ariaLabel: string
  minLabel?: string
  maxLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const fraction = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(1, Math.max(0, (props.modelValue - props.min) / span))
})

const fillStyle = computed(() => ({ width: `${Math.round(fraction.value * 10000) / 100}%` }))

function onInput(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  emit('update:modelValue', Number(input.value))
}
</script>

<template>
  <div
    class="press relative h-6 w-full overflow-hidden rounded-full bg-fill focus-within:ring-2 focus-within:ring-primary/40"
  >
    <div data-fill class="absolute inset-y-0 left-0 bg-primary" :style="fillStyle" />
    <span
      v-if="props.minLabel"
      data-min-label
      class="pointer-events-none absolute inset-y-0 left-2 flex items-center text-small font-semibold text-white/70"
    >
      {{ props.minLabel }}
    </span>
    <span
      v-if="props.maxLabel"
      data-max-label
      class="pointer-events-none absolute inset-y-0 right-2 flex items-center text-small font-semibold text-white/70"
    >
      {{ props.maxLabel }}
    </span>
    <input
      type="range"
      :min="props.min"
      :max="props.max"
      :step="props.step"
      :value="props.modelValue"
      :aria-label="props.ariaLabel"
      class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      @input="onInput"
    />
  </div>
</template>
