<script setup lang="ts">
import { onUnmounted, useTemplateRef } from 'vue'
import { DRAWER_PEEK, uiScale } from '~/utils/ui-unit'

defineProps<{
  label: string
  hidden?: boolean
}>()

const collapsed = defineModel<boolean>('collapsed', { default: false })

const TAP_SLOP = 8
const EXPAND_DRAG = 24
const COLLAPSE_DRAG = 40
const FLICK_VELOCITY = 0.11
const SAMPLE_INTERVAL = 8
const VELOCITY_IDLE = 120
const RUBBER_BAND_FACTOR = 0.55

const root = useTemplateRef<HTMLElement>('root')
let activePointerId: number | null = null
let startY = 0
let baseY = 0
let sheetHeight = 0
let dragDelta = 0
let moved = false
let velocity = 0
let sampleY = 0
let sampleTime = 0

function presentationOffset(element: HTMLElement): number | null {
  const transform = getComputedStyle(element).transform
  if (!transform || transform === 'none' || !('DOMMatrixReadOnly' in window)) return null
  return new DOMMatrixReadOnly(transform).m42
}

function rubberBand(target: number): number {
  if (target < 0) return -resist(-target)
  if (target > sheetHeight) return sheetHeight + resist(target - sheetHeight)
  return target
}

function resist(overshoot: number): number {
  return (
    (overshoot * sheetHeight * RUBBER_BAND_FACTOR) / (sheetHeight + RUBBER_BAND_FACTOR * overshoot)
  )
}

function renderOffset(element: HTMLElement, y: number): void {
  element.style.transition = 'none'
  element.style.transform = `translateY(${Math.round(y * 100) / 100}px)`
}

function onGrabberPointerDown(event: PointerEvent): void {
  const element = root.value
  if (!element || !event.isPrimary) return
  if (activePointerId !== null) finishDrag()
  activePointerId = event.pointerId
  element.setPointerCapture(event.pointerId)
  sheetHeight = element.getBoundingClientRect().height
  baseY =
    presentationOffset(element) ?? (collapsed.value ? sheetHeight - DRAWER_PEEK * uiScale() : 0)
  startY = event.clientY
  dragDelta = 0
  moved = false
  velocity = 0
  sampleY = event.clientY
  sampleTime = performance.now()
  window.addEventListener('pointerdown', onForeignPointerDown)
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

// SAFETY: some WebViews deliver neither pointerup nor pointercancel mid-drag,
// leaving the drawer at its dragged offset. The next primary pointerdown is the
// release signal they still send, so it finishes the drag.
function onForeignPointerDown(event: PointerEvent): void {
  if (event.pointerId === activePointerId || !event.isPrimary) return
  finishDrag()
}

function onWindowPointerMove(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  const element = root.value
  if (!element) return
  dragDelta = event.clientY - startY
  if (Math.abs(dragDelta) > TAP_SLOP) moved = true
  const now = performance.now()
  const elapsed = now - sampleTime
  if (elapsed >= SAMPLE_INTERVAL) {
    velocity = (event.clientY - sampleY) / elapsed
    sampleY = event.clientY
    sampleTime = now
  }
  renderOffset(element, rubberBand(baseY + dragDelta))
}

function endDrag(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  finishDrag()
}

function finishDrag(): void {
  removeDragListeners()
  activePointerId = null
  const element = root.value
  if (element) {
    element.style.transition = ''
    element.style.transform = ''
  }
  if (!moved) return
  const releaseVelocity = performance.now() - sampleTime > VELOCITY_IDLE ? 0 : velocity
  if (collapsed.value) {
    if (dragDelta <= -EXPAND_DRAG || releaseVelocity < -FLICK_VELOCITY) collapsed.value = false
    return
  }
  if (dragDelta >= COLLAPSE_DRAG || releaseVelocity > FLICK_VELOCITY) collapsed.value = true
}

function removeDragListeners(): void {
  window.removeEventListener('pointerdown', onForeignPointerDown)
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

function onGrabberClick(): void {
  if (moved) {
    moved = false
    return
  }
  collapsed.value = !collapsed.value
}

onUnmounted(removeDragListeners)
</script>

<template>
  <section
    ref="root"
    class="base-drawer flex flex-col absolute inset-x-0 bottom-0 z-20 rounded-t-[20px] bg-surface-elevated pb-[calc(env(safe-area-inset-bottom,0px)+0.25rem)] shadow-xl"
    :class="{ 'base-drawer-collapsed': collapsed, 'base-drawer-hidden': hidden }"
    role="region"
    :aria-label="label"
  >
    <button
      type="button"
      class="h-8 w-full flex flex-none touch-none items-center justify-center"
      :aria-label="label"
      :aria-expanded="!collapsed"
      :tabindex="hidden ? -1 : undefined"
      @pointerdown="onGrabberPointerDown"
      @click="onGrabberClick"
    >
      <span class="h-1 w-8 rounded-full bg-fill" aria-hidden="true" />
    </button>

    <div
      class="flex min-h-0 flex-1 flex-col"
      :aria-hidden="collapsed || hidden ? 'true' : undefined"
    >
      <slot />
    </div>
  </section>
</template>

<style scoped>
.base-drawer:not(.sheet-enter-active):not(.sheet-leave-active) {
  transition: transform 320ms var(--ease-drawer);
}
.base-drawer-collapsed:not(.sheet-enter-active):not(.sheet-leave-active) {
  transition: transform 180ms var(--ease-out);
}
.base-drawer-collapsed {
  transform: translateY(calc(100% - calc(32 * var(--ui-unit))));
}
.base-drawer-hidden {
  transform: translateY(100%);
}
@media (prefers-reduced-motion: reduce) {
  .base-drawer:not(.sheet-enter-active):not(.sheet-leave-active) {
    transition: none;
  }
}
</style>
