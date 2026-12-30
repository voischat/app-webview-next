<script setup lang="ts">
import {
  Calendar,
  CalendarDay,
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  CalendarWeekday,
  CalendarWeekdays,
  CalendarWeeks,
  type CalendarValue,
} from '@ui-sdk/vue/calendar'
import { Dialog, DialogBackdrop, DialogContent, DialogTitle } from '@ui-sdk/vue/dialog'
import { computed, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { uiScale } from '~/utils/ui-unit'

const props = defineProps<{
  open: boolean
  value: string | null
}>()

const emit = defineEmits<{
  cancel: []
  confirm: [date: string]
}>()

const { locale, t } = useI18n({ useScope: 'global' })
const selectedDate = shallowRef(props.value ?? localISODate())
const maxDate = shallowRef(localISODate())
const viewMonth = shallowRef(monthOf(selectedDate.value))
const slideDirection = shallowRef<'next' | 'prev'>('next')
const dragging = shallowRef(false)
const dragOffset = shallowRef(0)

watch(
  () => [props.open, props.value] as const,
  ([isOpen, value]) => {
    if (!isOpen) return
    selectedDate.value = value ?? localISODate()
    maxDate.value = localISODate()
    viewMonth.value = monthOf(selectedDate.value)
  },
)

function localISODate(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function monthOf(iso: string): string {
  return iso.slice(0, 7)
}

function addMonths(month: string, delta: number): string {
  const shifted = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + delta, 1),
  )
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`
}

function setMonth(month: string): void {
  if (month === viewMonth.value) return
  slideDirection.value = month > viewMonth.value ? 'next' : 'prev'
  viewMonth.value = month
}

function handleOpenChange(isOpen: boolean): void {
  if (!isOpen) emit('cancel')
}

function handleValueChange(value: CalendarValue): void {
  if (value !== null && !Array.isArray(value)) selectedDate.value = value
}

function confirm(): void {
  emit('confirm', selectedDate.value)
}

const TAP_SLOP = 8
const SWIPE_DRAG = 40
const FLICK_VELOCITY = 0.5
const DRAG_RESISTANCE = 0.35
const SAMPLE_INTERVAL = 8
const VELOCITY_IDLE = 120

const viewport = useTemplateRef<HTMLElement>('viewport')

const panelStyle = computed(() => {
  if (!dragging.value && dragOffset.value === 0) return undefined
  const offset = Number(dragOffset.value.toFixed(2))
  return { transform: `translateX(${offset}px)` }
})

let activePointerId: number | null = null
let startX = 0
let startY = 0
let deltaX = 0
let locked: 'h' | 'v' | null = null
let velocity = 0
let sampleX = 0
let sampleTime = 0

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || activePointerId !== null) return
  if (viewport.value == null) return
  activePointerId = event.pointerId
  startX = event.clientX
  startY = event.clientY
  deltaX = 0
  locked = null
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
    if (locked === 'v') return
    viewport.value?.setPointerCapture(event.pointerId)
    dragging.value = true
    sampleX = event.clientX
    sampleTime = performance.now()
  }
  if (locked !== 'h') return
  deltaX = dx
  const now = performance.now()
  const elapsed = now - sampleTime
  if (elapsed >= SAMPLE_INTERVAL) {
    velocity = (event.clientX - sampleX) / elapsed
    sampleX = event.clientX
    sampleTime = now
  }
  dragOffset.value = deltaX * DRAG_RESISTANCE
}

function endDrag(event: PointerEvent): void {
  if (event.pointerId !== activePointerId) return
  removeDragListeners()
  const wasHorizontal = locked === 'h'
  activePointerId = null
  locked = null
  const releaseVelocity = performance.now() - sampleTime > VELOCITY_IDLE ? 0 : velocity
  const threshold = SWIPE_DRAG * uiScale()
  const wantsNext = deltaX <= -threshold || (deltaX < 0 && releaseVelocity < -FLICK_VELOCITY)
  const wantsPrev = deltaX >= threshold || (deltaX > 0 && releaseVelocity > FLICK_VELOCITY)
  settleDrag()
  if (!wasHorizontal) return
  if (wantsNext && viewMonth.value < monthOf(maxDate.value)) {
    setMonth(addMonths(viewMonth.value, 1))
    return
  }
  if (wantsPrev) setMonth(addMonths(viewMonth.value, -1))
}

function settleDrag(): void {
  dragging.value = false
  dragOffset.value = 0
  const panel = viewport.value?.querySelector<HTMLElement>('.cal-panel')
  if (panel) panel.style.transform = ''
}

function removeDragListeners(): void {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', endDrag)
  window.removeEventListener('pointercancel', endDrag)
}

onUnmounted(removeDragListeners)
</script>

<template>
  <Dialog :open="open" @update:open="handleOpenChange">
    <DialogBackdrop class="fixed inset-0 bg-black/50" />

    <DialogContent
      class="track-calendar-sheet fixed top-auto right-auto bottom-0 left-1/2 m-0 h-fit w-full max-w-sm -translate-x-1/2 flex flex-col overflow-hidden rounded-t-[28px] bg-surface-dialog px-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] pt-7 text-text-primary shadow-xl max-h-[calc(var(--app-height,100vh)-4rem)]"
    >
      <DialogTitle class="flex-none text-center text-subtitle font-semibold">
        {{ t('device.selectDate') }}
      </DialogTitle>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Calendar
          class="track-calendar-body mt-7"
          :value="selectedDate"
          :month="viewMonth"
          :locale="locale"
          :fixed-weeks="true"
          :max="maxDate"
          :unavailable="{ after: maxDate }"
          @value-change="handleValueChange"
          @update:month="setMonth"
        >
          <div
            ref="viewport"
            class="cal-viewport"
            :class="{ 'cal-dragging': dragging }"
            :data-dir="slideDirection"
            @pointerdown="onPointerDown"
          >
            <div class="flex items-center justify-between px-2">
              <CalendarPrevious
                class="cal-nav press-tint flex items-center justify-center rounded-full text-2xl text-text-primary @hover:bg-surface-muted active:bg-surface-muted data-[disabled]:opacity-40"
              >
                <span class="i-ph-caret-left" aria-hidden="true" />
              </CalendarPrevious>
              <CalendarHeading class="text-header font-medium" />
              <CalendarNext
                class="cal-nav press-tint flex items-center justify-center rounded-full text-2xl text-text-primary @hover:bg-surface-muted active:bg-surface-muted data-[disabled]:opacity-40"
              >
                <span class="i-ph-caret-right" aria-hidden="true" />
              </CalendarNext>
            </div>

            <div class="cal-stage">
              <Transition name="cal-month-slide">
                <div :key="viewMonth" class="cal-panel" :style="panelStyle">
                  <CalendarGrid class="mt-4 w-full border-collapse">
                    <CalendarWeekdays v-slot="{ index }">
                      <CalendarWeekday
                        :index="index"
                        class="h-9 text-center text-small font-normal text-text-secondary"
                      />
                    </CalendarWeekdays>
                    <CalendarWeeks v-slot="{ cell }">
                      <CalendarDay
                        :value="cell.date"
                        class="track-calendar-day h-11 p-0 text-center text-body"
                        >{{ Number(cell.date.slice(-2)) }}</CalendarDay
                      >
                    </CalendarWeeks>
                  </CalendarGrid>
                </div>
              </Transition>
            </div>
          </div>
        </Calendar>
      </div>

      <footer class="track-calendar-footer mt-7 flex flex-none space-x-3">
        <button
          type="button"
          class="press h-12 flex-1 rounded-button bg-surface-muted text-header font-medium"
          @click="emit('cancel')"
        >
          {{ t('modal.cancel') }}
        </button>
        <button
          type="button"
          class="press h-12 flex-1 rounded-button bg-primary text-header font-medium text-primary-text"
          @click="confirm"
        >
          {{ t('modal.ok') }}
        </button>
      </footer>
    </DialogContent>
  </Dialog>
</template>

<style scoped>
.cal-viewport {
  --cal-enter-from: 100%;
  --cal-leave-to: -100%;
  position: relative;
  overflow: hidden;
  touch-action: pan-y;
}

.cal-viewport[data-dir='prev'] {
  --cal-enter-from: -100%;
  --cal-leave-to: 100%;
}

.cal-stage {
  position: relative;
  overflow: hidden;
}

.cal-panel {
  position: relative;
  transition: transform 200ms var(--ease-out);
}

.cal-month-slide-enter-active,
.cal-month-slide-leave-active {
  transition: transform 220ms var(--ease-out);
}

.cal-month-slide-enter-from {
  transform: translateX(var(--cal-enter-from));
}

.cal-month-slide-leave-to {
  transform: translateX(var(--cal-leave-to));
}

.cal-month-slide-leave-active {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
}

.cal-dragging .cal-panel {
  transition: none;
}

.cal-nav {
  width: calc(40 * var(--ui-unit));
  height: calc(40 * var(--ui-unit));
}

.track-calendar-day {
  position: relative;
  isolation: isolate;
  font-size: calc(15.75 * var(--ui-unit));
  white-space: nowrap;
  vertical-align: middle;
  transition:
    color 150ms var(--ease-out),
    opacity 150ms var(--ease-out);
}

.track-calendar-day::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: calc(45 * var(--ui-unit));
  height: calc(45 * var(--ui-unit));
  margin: calc(-22.5 * var(--ui-unit)) 0 0 calc(-22.5 * var(--ui-unit));
  border-radius: 50%;
  background-color: var(--color-primary);
  z-index: -1;
  opacity: 0;
  transform: scale(0.6);
  transition:
    transform 150ms var(--ease-out),
    opacity 150ms var(--ease-out);
}

.track-calendar-day[data-selected] {
  color: var(--color-primary-text);
}

.track-calendar-day[data-selected]::before {
  opacity: 1;
  transform: scale(1);
}

.track-calendar-day[data-outside],
.track-calendar-day[data-unavailable] {
  color: var(--color-text-secondary);
  opacity: 0.4;
}

@media (max-height: 640px) {
  .track-calendar-sheet {
    padding-top: calc(18 * var(--ui-unit));
    padding-bottom: calc(calc(13.5 * var(--ui-unit)) + env(safe-area-inset-bottom, 0px));
  }

  .track-calendar-body,
  .track-calendar-footer {
    margin-top: calc(13.5 * var(--ui-unit));
  }

  .track-calendar-day {
    height: calc(40.5 * var(--ui-unit));
  }

  .track-calendar-day::before {
    width: calc(40.5 * var(--ui-unit));
    height: calc(40.5 * var(--ui-unit));
    margin: calc(-20.25 * var(--ui-unit)) 0 0 calc(-20.25 * var(--ui-unit));
  }
}

@media (prefers-reduced-motion: reduce) {
  .cal-panel {
    transition: none;
  }

  .cal-month-slide-enter-active,
  .cal-month-slide-leave-active {
    transition: opacity 160ms;
  }

  .cal-month-slide-enter-from,
  .cal-month-slide-leave-to {
    transform: none;
    opacity: 0;
  }

  .track-calendar-day::before {
    transform: none;
    transition: opacity 150ms;
  }

  .track-calendar-day[data-selected]::before {
    transform: none;
  }
}
</style>
