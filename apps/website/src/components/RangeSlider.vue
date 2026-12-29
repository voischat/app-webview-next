<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  modelValue: number
  min: number
  max: number
  step: number
  ariaLabel: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const fraction = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(1, Math.max(0, (props.modelValue - props.min) / span))
})

const roundedPositionPercent = computed(() => Math.round(fraction.value * 10000) / 100)

const fillStyle = computed(() => ({ width: `${roundedPositionPercent.value}%` }))

const thumbStyle = computed(() => ({
  left: `${roundedPositionPercent.value}%`,
  transform: 'translate(-50%, -50%)',
}))

function onInput(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  emit('update:modelValue', Number(input.value))
}
</script>

<template>
  <div
    class="press relative h-6 w-full rounded-full focus-within:ring-2 focus-within:ring-primary/40"
  >
    <div class="absolute top-1/2 h-1.5 w-full -translate-y-1/2 rounded-full bg-fill">
      <div data-fill class="h-full rounded-full bg-primary" :style="fillStyle" />
    </div>
    <div
      data-thumb
      class="absolute top-1/2 h-6 w-6 rounded-full border border-surface bg-surface-elevated shadow"
      :style="thumbStyle"
    />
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
