<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useTemplateRef } from 'vue'

defineProps<{
  label: string
  hidden?: boolean
}>()

const collapsed = defineModel<boolean>('collapsed', { default: false })

const PEEK_HEIGHT = 44
const TAP_SLOP = 8
const EXPAND_DRAG = 24
const COLLAPSE_DRAG = 40

const root = useTemplateRef<HTMLElement>('root')
const dragging = shallowRef(false)
const dragY = shallowRef(0)
let startY = 0
let baseY = 0
let sheetHeight = 0
let moved = false

const sheetStyle = computed(() =>
  dragging.value ? { transform: `translateY(${dragY.value}px)`, transition: 'none' } : undefined,
)

function onGrabberPointerDown(event: PointerEvent): void {
  sheetHeight = root.value?.getBoundingClientRect().height ?? 0
  baseY = collapsed.value ? sheetHeight - PEEK_HEIGHT : 0
  startY = event.clientY
  moved = false
  dragY.value = baseY
  dragging.value = true
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onWindowPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const raw = event.clientY - startY
  if (Math.abs(raw) > TAP_SLOP) moved = true
  dragY.value = Math.min(sheetHeight, Math.max(0, baseY + raw))
}

function endDrag(): void {
  if (!dragging.value) return
  removeDragListeners()
  dragging.value = false
  if (!moved) return
  const y = dragY.value
  if (y < baseY) {
    if (collapsed.value && baseY - y >= EXPAND_DRAG) collapsed.value = false
    return
  }
  if (!collapsed.value && y >= COLLAPSE_DRAG) collapsed.value = true
}

function removeDragListeners(): void {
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
    class="base-drawer flex flex-col absolute inset-x-0 bottom-0 z-20 rounded-t-[20px] bg-surface-elevated pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] shadow-xl"
    :class="{ 'base-drawer-collapsed': collapsed, 'base-drawer-hidden': hidden }"
    :style="sheetStyle"
    role="region"
    :aria-label="label"
  >
    <button
      type="button"
      class="h-11 w-full flex flex-none touch-none items-center justify-center"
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
.base-drawer {
  transition: transform 220ms ease-out;
}
.base-drawer-collapsed {
  transform: translateY(calc(100% - 44px));
}
.base-drawer-hidden {
  transform: translateY(100%);
}
</style>

<style>
.sheet-enter-active,
.sheet-leave-active {
  transition: transform 220ms ease-out;
}
.sheet-enter-from,
.sheet-leave-to {
  transform: translateY(100%);
}
</style>
