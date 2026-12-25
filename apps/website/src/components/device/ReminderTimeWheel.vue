<script lang="ts">
let wheelInstanceCount = 0
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  REMINDER_HOURS,
  REMINDER_MINUTES,
  REMINDER_PERIODS,
  formatReminderTime,
  parseReminderTime,
} from '~/utils/reminder-time'
import type { ReminderTimeParts } from '~/utils/reminder-time'
import {
  WHEEL_ROW_HEIGHT,
  createVelocityTracker,
  nearestWheelPosition,
  projectWheelTarget,
  wheelOffset,
  wheelRowStyle,
  wrapWheelIndex,
} from '~/utils/reminder-wheel'
import { uiScale } from '~/utils/ui-unit'

const WHEEL_HEIGHT = 220
const WHEEL_SETTLE_DELAY_MS = 120
const VISIBLE_OFFSET_LIMIT = 3.4
const PERSPECTIVE_PX = 700
const BLUR_VISIBLE_THRESHOLD = 0.05
const ROTATION_VISIBLE_THRESHOLD = 0.03
const DRAG_MOVE_THRESHOLD = 4
const PAGE_STEP = Math.round(WHEEL_HEIGHT / WHEEL_ROW_HEIGHT) - 1

type ColumnKey = 'period' | 'hour' | 'minute'
type TemplateRef = Element | ComponentPublicInstance | null
type Timer = ReturnType<typeof setTimeout>

interface ColumnText {
  label: string
  optionLabels: string[]
}

interface WheelColumnView {
  key: ColumnKey
  label: string
  options: string[]
}

interface WheelAnimation {
  from: number
  to: number
  start: number | null
  duration: number
}

interface DragState {
  key: ColumnKey
  pointerId: number
  startY: number
  startPosition: number
  moved: boolean
}

const COLUMN_KEYS: ColumnKey[] = ['period', 'hour', 'minute']

const COLUMN_COUNTS = {
  period: REMINDER_PERIODS.length,
  hour: REMINDER_HOURS.length,
  minute: REMINDER_MINUTES.length,
} satisfies Record<ColumnKey, number>

const COLUMN_CYCLIC = {
  period: false,
  hour: true,
  minute: true,
} satisfies Record<ColumnKey, boolean>

const COLUMN_WIDTH_CLASS = {
  period: 'reminder-time-frame-period',
  hour: 'reminder-time-frame-hour',
  minute: 'reminder-time-frame-minute',
} satisfies Record<ColumnKey, string>

const model = defineModel<string>({ required: true })
const { t } = useI18n({ useScope: 'global' })
const instanceId = (wheelInstanceCount += 1)

const { width: viewportWidth } = useWindowSize()
const rowHeight = computed(() => WHEEL_ROW_HEIGHT * uiScale(viewportWidth.value))
const wheelHeight = computed(() => WHEEL_HEIGHT * uiScale(viewportWidth.value))
const wheelInset = computed(() => (wheelHeight.value - rowHeight.value) / 2)

const wheelStyle = computed(() => ({
  '--wheel-row-height': `${rowHeight.value}px`,
  '--wheel-height': `${wheelHeight.value}px`,
  '--wheel-inset': `${wheelInset.value}px`,
}))

const columnText = computed<Record<ColumnKey, ColumnText>>(() => ({
  period: {
    label: t('device.reminderPeriod'),
    optionLabels: REMINDER_PERIODS.map((period) =>
      period === 'am' ? t('device.reminderAM') : t('device.reminderPM'),
    ),
  },
  hour: {
    label: t('device.reminderHour'),
    optionLabels: REMINDER_HOURS.map((hour) => String(hour)),
  },
  minute: {
    label: t('device.reminderMinute'),
    optionLabels: REMINDER_MINUTES.map((minute) => String(minute).padStart(2, '0')),
  },
}))

const columns = computed<WheelColumnView[]>(() =>
  COLUMN_KEYS.map((key) => {
    const text = columnText.value[key]
    return { key, label: text.label, options: text.optionLabels }
  }),
)

function baseIndexFor(key: ColumnKey, parts: ReminderTimeParts): number {
  if (key === 'period') return parts.period === 'am' ? 0 : 1
  if (key === 'hour') return parts.hour - 1
  return parts.minute
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

const initialParts = parseReminderTime(model.value)
const positions = {
  period: baseIndexFor('period', initialParts),
  hour: baseIndexFor('hour', initialParts),
  minute: baseIndexFor('minute', initialParts),
} satisfies Record<ColumnKey, number>
const selectedIndexes = { ...positions }

const keyboardFocus = shallowRef(false)
let keyboardInput = false
const tracker = createVelocityTracker()
const listboxEls = new Map<ColumnKey, HTMLElement>()
const optionEls = new Map<ColumnKey, HTMLElement[]>()
const animations = new Map<ColumnKey, WheelAnimation>()
const wheelTimers = new Map<ColumnKey, Timer>()
let drag: DragState | null = null
let suppressClick = false
let animationFrame = 0

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function optionId(key: ColumnKey, index: number): string {
  return `${instanceId}-${key}-${index}`
}

function logicalIndexAt(key: ColumnKey, position: number): number {
  const count = COLUMN_COUNTS[key]
  if (COLUMN_CYCLIC[key]) return wrapWheelIndex(Math.round(position), count)
  return clampValue(Math.round(position), 0, count - 1)
}

function columnTargetAt(key: ColumnKey, position: number): number {
  const count = COLUMN_COUNTS[key]
  if (COLUMN_CYCLIC[key]) return Math.round(position)
  return clampValue(Math.round(position), 0, count - 1)
}

function renderColumn(key: ColumnKey): void {
  const options = optionEls.get(key)
  if (!options) return
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  const position = positions[key]
  const reducedMotion = prefersReducedMotion()
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]
    if (!option) continue
    const offset = wheelOffset(index, position, count, cyclic)
    if (Math.abs(offset) > VISIBLE_OFFSET_LIMIT) {
      if (option.style.opacity !== '0') option.style.opacity = '0'
      continue
    }
    const style = wheelRowStyle(offset)
    option.style.opacity = String(style.opacity)
    option.style.filter = style.blur < BLUR_VISIBLE_THRESHOLD ? '' : `blur(${style.blur}px)`
    const translate = `translate3d(0, ${round2(wheelInset.value + offset * rowHeight.value)}px, 0)`
    option.style.transform =
      reducedMotion || Math.abs(offset) < ROTATION_VISIBLE_THRESHOLD
        ? translate
        : `${translate} perspective(${PERSPECTIVE_PX}px) rotateX(${style.rotation}deg)`
  }
}

function syncAccessibility(key: ColumnKey): void {
  const options = optionEls.get(key)
  if (!options) return
  const selected = selectedIndexes[key]
  for (let index = 0; index < options.length; index += 1) {
    const option = options[index]
    if (option) option.setAttribute('aria-selected', index === selected ? 'true' : 'false')
  }
  const listbox = listboxEls.get(key)
  const selectedOption = options[selected]
  if (listbox && selectedOption) listbox.setAttribute('aria-activedescendant', selectedOption.id)
}

function emitLogicalChange(key: ColumnKey, baseIndex: number): void {
  const parts = parseReminderTime(model.value)
  if (baseIndexFor(key, parts) === baseIndex) return
  if (key === 'period') {
    const period = REMINDER_PERIODS[baseIndex]
    if (period === undefined) return
    model.value = formatReminderTime({ ...parts, period })
    return
  }
  if (key === 'hour') {
    const hour = REMINDER_HOURS[baseIndex]
    if (hour === undefined) return
    model.value = formatReminderTime({ ...parts, hour })
    return
  }
  const minute = REMINDER_MINUTES[baseIndex]
  if (minute === undefined) return
  model.value = formatReminderTime({ ...parts, minute })
}

function setSelectedIndex(key: ColumnKey, index: number): void {
  if (selectedIndexes[key] === index) return
  selectedIndexes[key] = index
  syncAccessibility(key)
  emitLogicalChange(key, index)
}

function clearWheelTimer(key: ColumnKey): void {
  const timer = wheelTimers.get(key)
  if (timer === undefined) return
  clearTimeout(timer)
  wheelTimers.delete(key)
}

function scheduleAnimationFrame(): void {
  if (animationFrame !== 0) return
  animationFrame = requestAnimationFrame(stepAnimations)
}

function stepAnimations(now: number): void {
  animationFrame = 0
  for (const [key, animation] of animations) {
    if (animation.start === null) animation.start = now
    const t = clampValue((now - animation.start) / animation.duration, 0, 1)
    if (t >= 1) {
      positions[key] = animation.to
      animations.delete(key)
    } else {
      const eased = 1 - (1 - t) ** 3
      positions[key] = animation.from + (animation.to - animation.from) * eased
    }
    renderColumn(key)
  }
  if (animations.size > 0) scheduleAnimationFrame()
}

function animateColumn(key: ColumnKey, target: number): void {
  const count = COLUMN_COUNTS[key]
  const to = COLUMN_CYCLIC[key] ? target : clampValue(target, 0, count - 1)
  const from = positions[key]
  animations.delete(key)
  clearWheelTimer(key)
  if (Math.abs(to - from) < 0.001 || prefersReducedMotion()) {
    positions[key] = to
    renderColumn(key)
    return
  }
  const duration = Math.min(320, Math.max(160, 140 + Math.abs(to - from) * 50))
  animations.set(key, { from, to, start: null, duration })
  scheduleAnimationFrame()
}

function snapColumn(key: ColumnKey, target: number): void {
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  animations.delete(key)
  clearWheelTimer(key)
  positions[key] = nearestWheelPosition(positions[key], target, count, cyclic)
  renderColumn(key)
}

function capturePointer(target: EventTarget | null, pointerId: number): void {
  if (!(target instanceof Element)) return
  try {
    target.setPointerCapture(pointerId)
  } catch {
    return
  }
}

function releasePointer(target: EventTarget | null, pointerId: number): void {
  if (!(target instanceof Element)) return
  if (!target.hasPointerCapture(pointerId)) return
  target.releasePointerCapture(pointerId)
}

function onPointerDown(key: ColumnKey, event: PointerEvent): void {
  if (event.button !== 0 || drag) return
  animations.delete(key)
  clearWheelTimer(key)
  suppressClick = false
  drag = {
    key,
    pointerId: event.pointerId,
    startY: event.clientY,
    startPosition: positions[key],
    moved: false,
  }
  tracker.reset()
  tracker.add(event.timeStamp, event.clientY)
  capturePointer(event.currentTarget, event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return
  const { key } = drag
  const count = COLUMN_COUNTS[key]
  const dy = event.clientY - drag.startY
  if (Math.abs(dy) > DRAG_MOVE_THRESHOLD) drag.moved = true
  const next = drag.startPosition - dy / rowHeight.value
  positions[key] = COLUMN_CYCLIC[key] ? next : clampValue(next, 0, count - 1)
  tracker.add(event.timeStamp, event.clientY)
  renderColumn(key)
  setSelectedIndex(key, logicalIndexAt(key, positions[key]))
}

function onPointerEnd(event: PointerEvent): void {
  if (!drag || drag.pointerId !== event.pointerId) return
  const { key, moved } = drag
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  const velocityPx = event.type === 'pointercancel' ? 0 : tracker.velocity(event.timeStamp)
  const target = projectWheelTarget(positions[key], velocityPx, rowHeight.value, count, cyclic)
  releasePointer(event.currentTarget, event.pointerId)
  drag = null
  suppressClick = moved
  setSelectedIndex(key, logicalIndexAt(key, target))
  animateColumn(key, target)
}

function onColumnClick(key: ColumnKey, event: MouseEvent): void {
  if (suppressClick) {
    suppressClick = false
    return
  }
  const element = event.currentTarget
  if (!(element instanceof HTMLElement)) return
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  const options = optionEls.get(key)
  const target = event.target
  const directIndex = target instanceof HTMLElement && options ? options.indexOf(target) : -1
  let logical: number
  if (directIndex >= 0) {
    logical = directIndex
  } else {
    const rect = element.getBoundingClientRect()
    const dy = event.clientY - (rect.top + rect.height / 2)
    const rowOffset = Math.round(dy / rowHeight.value)
    const base = logicalIndexAt(key, positions[key])
    logical = cyclic
      ? wrapWheelIndex(base + rowOffset, count)
      : clampValue(base + rowOffset, 0, count - 1)
  }
  setSelectedIndex(key, logical)
  animateColumn(key, nearestWheelPosition(positions[key], logical, count, cyclic))
}

function onColumnKeydown(key: ColumnKey, event: KeyboardEvent): void {
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  const current = selectedIndexes[key]
  let target: number
  if (event.key === 'ArrowUp') {
    target = cyclic ? wrapWheelIndex(current - 1, count) : clampValue(current - 1, 0, count - 1)
  } else if (event.key === 'ArrowDown') {
    target = cyclic ? wrapWheelIndex(current + 1, count) : clampValue(current + 1, 0, count - 1)
  } else if (event.key === 'PageUp') {
    target = cyclic
      ? wrapWheelIndex(current - PAGE_STEP, count)
      : clampValue(current - PAGE_STEP, 0, count - 1)
  } else if (event.key === 'PageDown') {
    target = cyclic
      ? wrapWheelIndex(current + PAGE_STEP, count)
      : clampValue(current + PAGE_STEP, 0, count - 1)
  } else if (event.key === 'Home') {
    target = 0
  } else if (event.key === 'End') {
    target = count - 1
  } else {
    return
  }
  event.preventDefault()
  setSelectedIndex(key, target)
  snapColumn(key, target)
}

function onColumnWheel(key: ColumnKey, event: WheelEvent): void {
  event.preventDefault()
  const count = COLUMN_COUNTS[key]
  const cyclic = COLUMN_CYCLIC[key]
  animations.delete(key)
  clearWheelTimer(key)
  const next = positions[key] + event.deltaY / rowHeight.value
  positions[key] = cyclic ? next : clampValue(next, 0, count - 1)
  renderColumn(key)
  setSelectedIndex(key, logicalIndexAt(key, positions[key]))
  const timer = setTimeout(() => {
    wheelTimers.delete(key)
    animateColumn(key, columnTargetAt(key, positions[key]))
  }, WHEEL_SETTLE_DELAY_MS)
  wheelTimers.set(key, timer)
}

function onWindowKeydown(): void {
  keyboardInput = true
}

function onWindowPointer(): void {
  keyboardInput = false
  keyboardFocus.value = false
}

function onWheelFocusIn(): void {
  keyboardFocus.value = keyboardInput
}

function onWheelFocusOut(event: FocusEvent): void {
  const root = event.currentTarget
  if (
    root instanceof HTMLElement &&
    event.relatedTarget instanceof Node &&
    root.contains(event.relatedTarget)
  ) {
    return
  }
  keyboardFocus.value = false
}

function onWheelKeydown(): void {
  keyboardInput = true
  keyboardFocus.value = true
}

function setListbox(key: ColumnKey, element: TemplateRef): void {
  if (element instanceof HTMLElement) listboxEls.set(key, element)
  else listboxEls.delete(key)
}

const columnRefSetters = {
  period: (element: TemplateRef) => setListbox('period', element),
  hour: (element: TemplateRef) => setListbox('hour', element),
  minute: (element: TemplateRef) => setListbox('minute', element),
} satisfies Record<ColumnKey, (element: TemplateRef) => void>

watch(
  () => model.value,
  (value) => {
    const parts = parseReminderTime(value)
    for (const key of COLUMN_KEYS) {
      const baseIndex = baseIndexFor(key, parts)
      if (selectedIndexes[key] === baseIndex) continue
      animations.delete(key)
      clearWheelTimer(key)
      selectedIndexes[key] = baseIndex
      positions[key] = baseIndex
      renderColumn(key)
      syncAccessibility(key)
    }
  },
)

watch(viewportWidth, () => {
  for (const key of COLUMN_KEYS) renderColumn(key)
})

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown, true)
  window.addEventListener('pointerdown', onWindowPointer, true)
  window.addEventListener('touchstart', onWindowPointer, { capture: true, passive: true })
  for (const key of COLUMN_KEYS) {
    const list = listboxEls.get(key)
    if (!list) continue
    optionEls.set(key, [...list.querySelectorAll<HTMLElement>('[role="option"]')])
    renderColumn(key)
    syncAccessibility(key)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('pointerdown', onWindowPointer, true)
  window.removeEventListener('touchstart', onWindowPointer, true)
  if (animationFrame !== 0) {
    cancelAnimationFrame(animationFrame)
    animationFrame = 0
  }
  for (const timer of wheelTimers.values()) clearTimeout(timer)
  wheelTimers.clear()
  animations.clear()
  optionEls.clear()
  listboxEls.clear()
  drag = null
  suppressClick = false
})
</script>

<template>
  <div
    class="reminder-time-wheel"
    :class="{ 'reminder-time-keyboard-focus': keyboardFocus }"
    role="group"
    :aria-label="t('device.reminderTime')"
    :style="wheelStyle"
    @focusin="onWheelFocusIn"
    @focusout="onWheelFocusOut"
    @keydown.capture="onWheelKeydown"
  >
    <div
      v-for="column in columns"
      :key="column.key"
      class="reminder-time-frame"
      :class="COLUMN_WIDTH_CLASS[column.key]"
    >
      <div
        :ref="columnRefSetters[column.key]"
        class="reminder-time-column"
        role="listbox"
        tabindex="0"
        :aria-label="column.label"
        @pointerdown="onPointerDown(column.key, $event)"
        @pointermove="onPointerMove"
        @pointerup="onPointerEnd"
        @pointercancel="onPointerEnd"
        @click="onColumnClick(column.key, $event)"
        @keydown="onColumnKeydown(column.key, $event)"
        @wheel="onColumnWheel(column.key, $event)"
      >
        <div
          v-for="(optionLabel, index) in column.options"
          :id="optionId(column.key, index)"
          :key="index"
          class="reminder-time-option"
          role="option"
        >
          {{ optionLabel }}
        </div>
      </div>
    </div>
    <div class="reminder-time-band" aria-hidden="true" />
  </div>
</template>

<style scoped>
.reminder-time-wheel {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  height: var(--wheel-height);
  -webkit-mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(0, 0, 0, 0.55) 8%,
    #000 24%,
    #000 76%,
    rgba(0, 0, 0, 0.55) 92%,
    transparent 100%
  );
  mask-image: linear-gradient(
    to bottom,
    transparent 0%,
    rgba(0, 0, 0, 0.55) 8%,
    #000 24%,
    #000 76%,
    rgba(0, 0, 0, 0.55) 92%,
    transparent 100%
  );
}

.reminder-time-band {
  position: absolute;
  left: 0;
  right: 0;
  top: var(--wheel-inset);
  height: var(--wheel-row-height);
  border-radius: calc(12 * var(--ui-unit));
  background: var(--color-surface-field);
  pointer-events: none;
}

.reminder-time-keyboard-focus .reminder-time-band {
  box-shadow: inset 0 0 0 2px rgba(84, 184, 147, 0.4);
}

.reminder-time-frame {
  position: relative;
  z-index: 1;
  flex: none;
  height: var(--wheel-height);
}

.reminder-time-frame-period {
  width: calc(72 * var(--ui-unit));
}

.reminder-time-frame-hour {
  width: calc(64 * var(--ui-unit));
}

.reminder-time-frame-minute {
  width: calc(72 * var(--ui-unit));
}

.reminder-time-column {
  position: relative;
  width: 100%;
  height: var(--wheel-height);
  overflow: hidden;
  touch-action: none;
  outline: none;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
}

.reminder-time-option {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: var(--wheel-row-height);
  line-height: var(--wheel-row-height);
  text-align: center;
  white-space: nowrap;
  font-size: calc(22.5 * var(--ui-unit));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
  user-select: none;
  -webkit-user-select: none;
  pointer-events: none;
  transform-origin: 50% 50%;
}
</style>
