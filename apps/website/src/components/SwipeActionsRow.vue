<script lang="ts">
export interface SwipeAction {
  icon: string
  label: string
  tone?: 'danger' | 'neutral'
  disabled?: boolean
  onSelect: () => void
}

let closeOpenRow: (() => void) | null = null
</script>

<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useTemplateRef } from 'vue'
import { uiScale } from '~/utils/ui-unit'

const props = defineProps<{ actions: SwipeAction[] }>()

const ACTION_WIDTH = 72
const TAP_SLOP = 8
const OPEN_DRAG = 24
const CLOSE_DRAG = 40
const FLICK_VELOCITY = 0.11
const SAMPLE_INTERVAL = 8
const VELOCITY_IDLE = 120
const RUBBER_BAND_FACTOR = 0.55

const revealVar = computed(() => `calc(${props.actions.length * ACTION_WIDTH} * var(--ui-unit))`)
const open = shallowRef(false)
const dragging = shallowRef(false)

const root = useTemplateRef<HTMLElement>('root')
const content = useTemplateRef<HTMLElement>('content')
const actionsEl = useTemplateRef<HTMLElement>('actions')

let revealPx = 0

function measureReveal(): number {
  const measured = actionsEl.value?.getBoundingClientRect().width ?? 0
  return measured > 0 ? measured : props.actions.length * ACTION_WIDTH * uiScale()
}

let activePointerId: number | null = null
let startX = 0
let startY = 0
let baseX = 0
let dragDelta = 0
let locked: 'h' | 'v' | null = null
let moved = false
let velocity = 0
let sampleX = 0
let sampleTime = 0

const closeThis = (): void => {
  open.value = false
  if (closeOpenRow === closeThis) closeOpenRow = null
}

function openRow(): void {
  if (closeOpenRow && closeOpenRow !== closeThis) closeOpenRow()
  closeOpenRow = closeThis
  open.value = true
}

function presentationOffset(element: HTMLElement): number | null {
  const transform = getComputedStyle(element).transform
  if (!transform || transform === 'none' || !('DOMMatrixReadOnly' in window)) return null
  return new DOMMatrixReadOnly(transform).m41
}

function resist(overshoot: number): number {
  return (overshoot * revealPx * RUBBER_BAND_FACTOR) / (revealPx + RUBBER_BAND_FACTOR * overshoot)
}

function rubberBand(target: number): number {
  if (target > 0) return 0
  if (target < -revealPx) return -revealPx - resist(-revealPx - target)
  return target
}

function renderOffset(element: HTMLElement, x: number): void {
  element.style.transition = 'none'
  element.style.transform = `translateX(${Math.round(x * 100) / 100}px)`
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || activePointerId !== null || props.actions.length === 0) return
  const element = content.value
  if (!element) return
  activePointerId = event.pointerId
  element.setPointerCapture(event.pointerId)
  startX = event.clientX
  startY = event.clientY
  revealPx = measureReveal()
  baseX = presentationOffset(element) ?? (open.value ? -revealPx : 0)
  dragDelta = 0
  locked = null
  moved = false
  velocity = 0
  sampleX = event.clientX
  sampleTime = performance.now()
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onPointerMove(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  const element = content.value
  if (!element) return
  const dx = event.clientX - startX
  const dy = event.clientY - startY
  if (locked === null) {
    if (Math.abs(dx) <= TAP_SLOP && Math.abs(dy) <= TAP_SLOP) return
    locked = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v'
    moved = locked === 'h'
    if (locked === 'v') return
    dragging.value = true
    sampleX = event.clientX
    sampleTime = performance.now()
  }
  if (locked !== 'h') return
  dragDelta = dx
  const now = performance.now()
  const elapsed = now - sampleTime
  if (elapsed >= SAMPLE_INTERVAL) {
    velocity = (event.clientX - sampleX) / elapsed
    sampleX = event.clientX
    sampleTime = now
  }
  renderOffset(element, rubberBand(baseX + dx))
}

function endDrag(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  removeDragListeners()
  activePointerId = null
  dragging.value = false
  const element = content.value
  if (element) {
    element.style.transition = ''
    element.style.transform = ''
  }
  if (locked !== 'h') return
  locked = null
  const releaseVelocity = performance.now() - sampleTime > VELOCITY_IDLE ? 0 : velocity
  if (open.value) {
    if (dragDelta >= CLOSE_DRAG || releaseVelocity > FLICK_VELOCITY) closeThis()
    return
  }
  if (dragDelta <= -OPEN_DRAG || releaseVelocity < -FLICK_VELOCITY) openRow()
}

function removeDragListeners(): void {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function onContentClick(event: MouseEvent): void {
  if (moved) {
    moved = false
    event.stopPropagation()
    event.preventDefault()
    return
  }
  if (open.value) {
    event.stopPropagation()
    event.preventDefault()
    closeThis()
  }
}

function runAction(action: SwipeAction): void {
  closeThis()
  action.onSelect()
}

onUnmounted(() => {
  removeDragListeners()
  if (closeOpenRow === closeThis) closeOpenRow = null
})
</script>

<template>
  <div
    ref="root"
    class="swipe-row h-full relative overflow-hidden"
    :class="{ 'swipe-row-open': open, 'swipe-row-dragging': dragging }"
    :style="{ '--swipe-reveal': revealVar }"
  >
    <div
      ref="actions"
      class="swipe-actions absolute inset-y-0 right-0 flex"
      :style="{ width: revealVar }"
    >
      <button
        v-for="action in actions"
        :key="action.label"
        type="button"
        class="h-full w-[72px] flex-none flex items-center justify-center press"
        :class="
          action.tone === 'danger'
            ? 'bg-danger text-danger-text'
            : 'bg-surface-muted text-text-primary'
        "
        :aria-label="action.label"
        :disabled="action.disabled ?? false"
        @click="runAction(action)"
      >
        <span :class="action.icon" class="text-xl" aria-hidden="true" />
      </button>
    </div>
    <div
      ref="content"
      class="swipe-content h-full relative touch-pan-y"
      @pointerdown="onPointerDown"
      @click.capture="onContentClick"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.swipe-content {
  transition: transform 200ms var(--ease-drawer);
}
.swipe-row-open .swipe-content {
  transform: translateX(calc(-1 * var(--swipe-reveal)));
}
.swipe-actions {
  transition: opacity 150ms var(--ease-out);
}
.swipe-row:not(.swipe-row-open):not(.swipe-row-dragging) .swipe-actions {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .swipe-content,
  .swipe-actions {
    transition: none;
  }
}
</style>
