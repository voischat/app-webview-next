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
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from 'vue'

const props = defineProps<{ actions: SwipeAction[] }>()

const REVEAL_DESIGN_PX = 72
const TAP_SLOP = 8
const OPEN_DRAG = 24
const CLOSE_DRAG = 40
const FLICK_VELOCITY = 0.11
const SAMPLE_INTERVAL = 8
const VELOCITY_IDLE = 120

const open = shallowRef(false)
const dragging = shallowRef(false)
const revealProgress = shallowRef(0)
const reduceMotion = shallowRef(false)

const content = useTemplateRef<HTMLElement>('content')

const actionsStyle = computed(() => {
  const style = { opacity: `${revealProgress.value}` }
  return reduceMotion.value
    ? style
    : { ...style, transform: `scale(${(0.4 + 0.6 * revealProgress.value).toFixed(3)})` }
})

let activePointerId: number | null = null
let startX = 0
let startY = 0
let dragDelta = 0
let locked: 'h' | 'v' | null = null
let moved = false
let velocity = 0
let sampleX = 0
let sampleTime = 0

const closeThis = (): void => {
  open.value = false
  revealProgress.value = 0
  if (closeOpenRow === closeThis) closeOpenRow = null
}

function openRow(): void {
  if (closeOpenRow && closeOpenRow !== closeThis) closeOpenRow()
  closeOpenRow = closeThis
  open.value = true
  revealProgress.value = 1
}

function setRevealProgress(dx: number): void {
  const travel = open.value ? REVEAL_DESIGN_PX - dx : -dx
  const progress = travel <= 0 ? 0 : travel >= REVEAL_DESIGN_PX ? 1 : travel / REVEAL_DESIGN_PX
  revealProgress.value = progress
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || activePointerId !== null || props.actions.length === 0) return
  const element = content.value
  if (!element) return
  activePointerId = event.pointerId
  element.setPointerCapture(event.pointerId)
  startX = event.clientX
  startY = event.clientY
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
  setRevealProgress(dx)
}

function endDrag(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  removeDragListeners()
  activePointerId = null
  dragging.value = false
  if (locked !== 'h') return
  locked = null
  const releaseVelocity = performance.now() - sampleTime > VELOCITY_IDLE ? 0 : velocity
  if (open.value) {
    if (dragDelta >= CLOSE_DRAG || releaseVelocity > FLICK_VELOCITY) closeThis()
    else revealProgress.value = 1
    return
  }
  if (dragDelta <= -OPEN_DRAG || releaseVelocity < -FLICK_VELOCITY) openRow()
  else revealProgress.value = 0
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

let motionCleanup: (() => void) | null = null

onMounted(() => {
  const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  if (!query) return
  reduceMotion.value = query.matches
  const handleChange = (event: MediaQueryListEvent): void => {
    reduceMotion.value = event.matches
  }
  if ('addEventListener' in query) {
    query.addEventListener('change', handleChange)
    motionCleanup = () => query.removeEventListener('change', handleChange)
  } else {
    query.addListener(handleChange)
    motionCleanup = () => query.removeListener(handleChange)
  }
})

onUnmounted(() => {
  removeDragListeners()
  motionCleanup?.()
  motionCleanup = null
  if (closeOpenRow === closeThis) closeOpenRow = null
})
</script>

<template>
  <div
    class="swipe-row h-full relative overflow-hidden"
    :class="{ 'swipe-row-open': open, 'swipe-row-dragging': dragging }"
  >
    <div
      ref="content"
      class="swipe-content h-full relative touch-pan-y"
      @pointerdown="onPointerDown"
      @click.capture="onContentClick"
    >
      <slot />
    </div>
    <div
      class="swipe-actions pointer-events-none absolute inset-y-0 right-0 flex items-center space-x-2 pr-2.5"
      :style="actionsStyle"
    >
      <button
        v-for="action in actions"
        :key="action.label"
        type="button"
        class="swipe-action-btn press flex-none flex items-center justify-center rounded-full p-2.5 shadow-sm disabled:opacity-50"
        :class="[
          action.tone === 'danger'
            ? 'bg-danger text-danger-text'
            : 'bg-surface-muted text-text-primary',
          open ? 'pointer-events-auto' : 'pointer-events-none',
        ]"
        :aria-label="action.label"
        :disabled="action.disabled ?? false"
        @click="runAction(action)"
      >
        <span :class="action.icon" class="text-lg leading-none" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.swipe-actions {
  transform-origin: right center;
  transition:
    transform 180ms var(--ease-drawer),
    opacity 150ms var(--ease-out);
}
.swipe-row-dragging .swipe-actions {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .swipe-actions {
    transition: none;
  }
}
</style>
