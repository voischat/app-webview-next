<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useTemplateRef } from 'vue'

/**
 * The map pages' bottom sheet: full width, as tall as its content, with a
 * grabber that discloses it. It has two states and no closed one: open shows
 * the content, collapsed leaves only the grabber strip in view. A tap toggles
 * them, a downward drag from open collapses, an upward drag from the strip
 * opens. A page hides the strip while another sheet owns the map. The page
 * brings any height cap and scroll area for list content.
 */
defineProps<{
  /** The sheet's accessible name, normally the active tab's label. */
  label: string
  /** Slides the sheet out of view while another sheet owns the map. */
  hidden?: boolean
}>()

const collapsed = defineModel<boolean>('collapsed', { default: false })

/** What stays in view once the sheet collapses: the grabber's own strip. */
const PEEK_HEIGHT = 44
/** Movement below this many pixels still counts as a tap on the grabber. */
const TAP_SLOP = 8
/** Upward drag from the strip that opens the sheet. */
const EXPAND_DRAG = 24
/** Downward drag from open that collapses instead of snapping back. */
const COLLAPSE_DRAG = 40

const root = useTemplateRef<HTMLElement>('root')
const dragging = shallowRef(false)
/** The sheet's translate in CSS pixels while a drag follows the pointer. */
const dragY = shallowRef(0)
let startY = 0
/** The translate at drag start: 0 when open, the strip's offset when collapsed. */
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
  // Window listeners keep the drag alive when the finger leaves the grabber.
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
  if (!moved) return // The click that follows handles a tap.
  const y = dragY.value
  if (y < baseY) {
    // Pulled up from the strip.
    if (collapsed.value && baseY - y >= EXPAND_DRAG) collapsed.value = false
    return
  }
  // Dragged down from open: collapse once it is more than a wobble.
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
/* A list sheet that mounts on demand slides in and out with these classes. */
.sheet-enter-active,
.sheet-leave-active {
  transition: transform 220ms ease-out;
}
.sheet-enter-from,
.sheet-leave-to {
  transform: translateY(100%);
}
</style>
