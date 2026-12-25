<script setup lang="ts">
import { shallowRef, useTemplateRef, watch } from 'vue'

const props = defineProps<{
  letters: readonly string[]
  label: string
  available?: ReadonlySet<string>
}>()

const emit = defineEmits<{ select: [letter: string] }>()

const BUBBLE_OFFSET = 12

const rail = useTemplateRef<HTMLElement>('rail')
const bubble = useTemplateRef<HTMLElement>('bubble')
const activeLetter = shallowRef<string | null>(null)

let activePointerId: number | null = null
let railRect: DOMRect | null = null
let lastX = 0
let lastY = 0

function letterAt(clientY: number, rect: DOMRect): string | null {
  if (rect.height === 0) return null
  const index = Math.floor(((clientY - rect.top) / rect.height) * props.letters.length)
  return props.letters[Math.min(Math.max(index, 0), props.letters.length - 1)] ?? null
}

function isAvailable(letter: string): boolean {
  return props.available?.has(letter) ?? true
}

function placeBubble(clientX: number, clientY: number): void {
  const element = bubble.value
  if (!element) return
  element.style.transform = `translate3d(${clientX - BUBBLE_OFFSET}px, ${clientY}px, 0) translate(-100%, -50%)`
}

function track(event: PointerEvent): void {
  if (railRect) {
    const letter = letterAt(event.clientY, railRect)
    if (letter) activeLetter.value = letter
  }
  lastX = event.clientX
  lastY = event.clientY
  placeBubble(lastX, lastY)
}

function select(letter: string): void {
  if (isAvailable(letter)) emit('select', letter)
}

function onPointerDown(event: PointerEvent): void {
  if (activePointerId !== null || !event.isPrimary) return
  const element = rail.value
  if (!element) return
  activePointerId = event.pointerId
  railRect = element.getBoundingClientRect()
  element.setPointerCapture(event.pointerId)
  track(event)
}

function onPointerMove(event: PointerEvent): void {
  if (activePointerId === null || event.pointerId !== activePointerId || !event.isPrimary) return
  track(event)
}

function onPointerEnd(event: PointerEvent): void {
  if (activePointerId === null || event.pointerId !== activePointerId || !event.isPrimary) return
  activePointerId = null
  railRect = null
  if (rail.value?.hasPointerCapture(event.pointerId)) {
    rail.value.releasePointerCapture(event.pointerId)
  }
  if (activeLetter.value && isAvailable(activeLetter.value)) emit('select', activeLetter.value)
  activeLetter.value = null
}

watch(
  activeLetter,
  (letter) => {
    if (letter) placeBubble(lastX, lastY)
  },
  { flush: 'post' },
)
</script>

<template>
  <nav
    ref="rail"
    class="az-index-rail flex touch-none flex-col items-center"
    :aria-label="label"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
  >
    <button
      v-for="letter in letters"
      :key="letter"
      type="button"
      class="min-h-0 w-5 flex-1 flex items-center justify-center text-[10px] leading-none text-text-secondary transition-opacity duration-150 ease-[var(--ease-out)]"
      :class="isAvailable(letter) ? '' : 'opacity-40'"
      :aria-disabled="!isAvailable(letter)"
      @click="select(letter)"
    >
      {{ letter }}
    </button>
    <div
      v-if="activeLetter"
      ref="bubble"
      class="pointer-events-none fixed left-0 top-0 z-20 h-14 w-14 flex items-center justify-center rounded-full bg-surface-muted text-subtitle font-semibold text-text-primary"
      style="transform: translate3d(-9999px, -9999px, 0)"
      role="status"
    >
      <span class="transition-opacity" :class="isAvailable(activeLetter) ? '' : 'opacity-40'">
        {{ activeLetter }}
      </span>
    </div>
  </nav>
</template>

<style scoped>
@media (max-height: 520px) {
  .az-index-rail {
    display: none;
  }
}
</style>
