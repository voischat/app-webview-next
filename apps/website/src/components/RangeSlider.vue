<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'

const props = defineProps<{
  modelValue: number
  min: number
  max: number
  step: number
  ariaLabel: string
  minLabel?: string
  maxLabel?: string
  valueLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const fraction = computed(() => {
  const span = props.max - props.min
  if (span <= 0) return 0
  return Math.min(1, Math.max(0, (props.modelValue - props.min) / span))
})

const percent = computed(() => Math.round(fraction.value * 10000) / 100)

const fillStyle = computed(() => ({ width: `${percent.value}%` }))

const dragging = shallowRef(false)
const bubbleVisible = computed(() => dragging.value)

const smoothedFraction = shallowRef(fraction.value)
let bubbleFrame: number | null = null

function stopBubbleLerp(): void {
  if (bubbleFrame != null) {
    window.cancelAnimationFrame(bubbleFrame)
    bubbleFrame = null
  }
}

watch(fraction, (target) => {
  stopBubbleLerp()
  const step = (): void => {
    const delta = target - smoothedFraction.value
    if (Math.abs(delta) <= 0.001) {
      smoothedFraction.value = target
      bubbleFrame = null
      return
    }
    smoothedFraction.value = smoothedFraction.value + delta * 0.25
    bubbleFrame = window.requestAnimationFrame(step)
  }
  bubbleFrame = window.requestAnimationFrame(step)
})

const bubbleStyle = computed(() => {
  const center = Math.round(Math.min(0.92, Math.max(0.08, smoothedFraction.value)) * 10000) / 100
  return { left: `${center}%` }
})

function onInput(event: Event): void {
  const input = event.target
  if (!(input instanceof HTMLInputElement)) return
  emit('update:modelValue', Number(input.value))
}

function onPointerDown(): void {
  dragging.value = true
}

function onPointerEnd(): void {
  dragging.value = false
}
</script>

<template>
  <div class="press relative h-6 w-full">
    <div data-capsule class="absolute inset-0 overflow-hidden rounded-full bg-fill">
      <div data-fill class="absolute inset-y-0 left-0 bg-primary" :style="fillStyle" />
    </div>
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
    <span
      v-if="props.valueLabel"
      data-value-bubble
      class="pointer-events-none absolute bottom-full mb-1 -translate-x-1/2 whitespace-nowrap rounded-lg bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-4 text-white transition-opacity duration-150 motion-reduce:transition-none"
      :class="bubbleVisible ? 'opacity-100' : 'opacity-0'"
      :style="bubbleStyle"
    >
      {{ props.valueLabel }}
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
      @pointerdown="onPointerDown"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
    />
  </div>
</template>
