<script setup lang="ts">
import { computed, onUnmounted, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'

/**
 * The map pages' bottom sheet: full width, with a grabber that taps or drags
 * down to dismiss. The parent owns whether the sheet exists and its height cap
 * (a `max-h-*` class from the consumer); the slot brings its own scroll area
 * (`min-h-0 overflow-y-auto`).
 */
defineProps<{
  /** The sheet's accessible name, normally the active tab's label. */
  label: string
}>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n({ useScope: 'global' })

/** Drag past this many CSS pixels to dismiss the drawer. */
const DISMISS_DRAG = 72
/** Movement below this many pixels still counts as a tap on the grabber. */
const TAP_SLOP = 8

const dragging = shallowRef(false)
const dragOffset = shallowRef(0)
/** True once a gesture moved; the click that follows must not also close. */
let dragged = false
let startY = 0

const sheetStyle = computed(() =>
  dragging.value
    ? { transform: `translateY(${dragOffset.value}px)`, transition: 'none' }
    : dragOffset.value > 0
      ? { transform: `translateY(${dragOffset.value}px)` }
      : undefined,
)

function onGrabberPointerDown(event: PointerEvent): void {
  startY = event.clientY
  dragged = false
  dragging.value = true
  // Window listeners keep the drag alive when the finger leaves the grabber.
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', endDrag)
  window.addEventListener('pointercancel', endDrag)
}

function onWindowPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const offset = Math.max(0, event.clientY - startY)
  dragOffset.value = offset
  if (offset > TAP_SLOP) dragged = true
}

function endDrag(): void {
  if (!dragging.value) return
  dragging.value = false
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
  const dismissed = dragOffset.value > DISMISS_DRAG
  dragOffset.value = 0
  if (dismissed) emit('close')
}

function onGrabberClick(): void {
  if (dragged) {
    dragged = false
    return
  }
  emit('close')
}

onUnmounted(endDrag)
</script>

<template>
  <section
    class="base-drawer flex flex-col absolute inset-x-0 bottom-0 z-20 rounded-t-[20px] bg-surface-elevated pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] shadow-xl"
    :style="sheetStyle"
    role="region"
    :aria-label="label"
  >
    <button
      type="button"
      class="mt-1 h-7 w-full flex flex-none touch-none items-center justify-center"
      :aria-label="t('modal.close')"
      @pointerdown="onGrabberPointerDown"
      @click="onGrabberClick"
    >
      <span class="h-1 w-8 rounded-full bg-fill" aria-hidden="true" />
    </button>

    <slot />
  </section>
</template>

<style scoped>
.base-drawer {
  transition: transform 180ms ease-out;
}
</style>
