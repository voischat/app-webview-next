<script setup lang="ts">
import { bindScrollPicker } from '@ui-sdk/core'
import { Listbox, ListboxItem } from '@ui-sdk/vue/listbox'
import { computed, onMounted, onUnmounted, shallowRef, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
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
  WHEEL_COPY_COUNT,
  WHEEL_ROW_HEIGHT,
  WHEEL_SINGLE_COPY_COUNT,
  baseIndexFromRendered,
  decodeRenderedValue,
  encodeRenderedValue,
  middleCopyFor,
  middleRenderedIndex,
  renderedWheelOptions,
  wheelRowStyle,
} from '~/utils/reminder-wheel'
import type { RenderedWheelOption } from '~/utils/reminder-wheel'

const WHEEL_HEIGHT = 220
const WHEEL_INSET = (WHEEL_HEIGHT - WHEEL_ROW_HEIGHT) / 2
const RECENTER_DELAY_MS = 200
const VISIBLE_MARGIN = 3
const PERSPECTIVE_PX = 700
const BLUR_VISIBLE_THRESHOLD = 0.05
const ROTATION_VISIBLE_THRESHOLD = 0.03

type ColumnKey = 'period' | 'hour' | 'minute'
type TemplateRef = Element | ComponentPublicInstance | null
type Timer = ReturnType<typeof setTimeout>

interface ColumnText {
  label: string
  optionLabels: string[]
}

interface WheelOptionView extends RenderedWheelOption {
  label: string
}

interface WheelColumnView {
  key: ColumnKey
  label: string
  options: WheelOptionView[]
}

const COLUMN_KEYS: ColumnKey[] = ['period', 'hour', 'minute']

const COLUMN_COUNTS = {
  period: REMINDER_PERIODS.length,
  hour: REMINDER_HOURS.length,
  minute: REMINDER_MINUTES.length,
} satisfies Record<ColumnKey, number>

const COLUMN_COPIES = {
  period: WHEEL_SINGLE_COPY_COUNT,
  hour: WHEEL_COPY_COUNT,
  minute: WHEEL_COPY_COUNT,
} satisfies Record<ColumnKey, number>

const COLUMN_MIDDLE_COPIES = {
  period: middleCopyFor(COLUMN_COPIES.period),
  hour: middleCopyFor(COLUMN_COPIES.hour),
  minute: middleCopyFor(COLUMN_COPIES.minute),
} satisfies Record<ColumnKey, number>

const COLUMN_WIDTH_CLASS = {
  period: 'reminder-time-frame-period',
  hour: 'reminder-time-frame-hour',
  minute: 'reminder-time-frame-minute',
} satisfies Record<ColumnKey, string>

const model = defineModel<string>({ required: true })
const { t } = useI18n({ useScope: 'global' })

const wheelStyle = {
  '--wheel-row-height': `${WHEEL_ROW_HEIGHT}px`,
  '--wheel-height': `${WHEEL_HEIGHT}px`,
  '--wheel-inset': `${WHEEL_INSET}px`,
}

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
    return {
      key,
      label: text.label,
      options: renderedWheelOptions(text.optionLabels.length, COLUMN_COPIES[key]).map((option) => ({
        ...option,
        label: text.optionLabels[option.baseIndex] ?? '',
      })),
    }
  }),
)

function baseIndexFor(key: ColumnKey, parts: ReminderTimeParts): number {
  if (key === 'period') return parts.period === 'am' ? 0 : 1
  if (key === 'hour') return parts.hour - 1
  return parts.minute
}

function middleRenderedValue(key: ColumnKey, baseIndex: number): string {
  return encodeRenderedValue(COLUMN_MIDDLE_COPIES[key], baseIndex)
}

function initialSelectedValues(value: string) {
  const parts = parseReminderTime(value)
  return {
    period: middleRenderedValue('period', baseIndexFor('period', parts)),
    hour: middleRenderedValue('hour', baseIndexFor('hour', parts)),
    minute: middleRenderedValue('minute', baseIndexFor('minute', parts)),
  } satisfies Record<ColumnKey, string>
}

const selectedValues = shallowRef<Record<ColumnKey, string>>(initialSelectedValues(model.value))
const keyboardFocus = shallowRef(false)
let keyboardInput = false
const columnHolders = new Map<ColumnKey, HTMLElement>()
const listboxEls = new Map<ColumnKey, HTMLElement>()
const pickerCleanups: Array<() => void> = []
const columnCleanups: Array<() => void> = []
const recenterTimers = new Map<ColumnKey, Timer>()
const pendingFrames = new Map<ColumnKey, number>()

function setColumnHolder(key: ColumnKey, el: TemplateRef): void {
  if (el instanceof HTMLElement) columnHolders.set(key, el)
  else columnHolders.delete(key)
}

const columnRefSetters = {
  period: (el: TemplateRef) => setColumnHolder('period', el),
  hour: (el: TemplateRef) => setColumnHolder('hour', el),
  minute: (el: TemplateRef) => setColumnHolder('minute', el),
} satisfies Record<ColumnKey, (el: TemplateRef) => void>

function clampIndex(value: number, max: number): number {
  return Math.min(max, Math.max(0, value))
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

function keyForListbox(list: HTMLElement): ColumnKey | undefined {
  for (const key of COLUMN_KEYS) {
    if (listboxEls.get(key) === list) return key
  }
  return undefined
}

function onWheelKeydown(event: KeyboardEvent): void {
  keyboardInput = true
  keyboardFocus.value = true
  if (event.key !== 'Home' && event.key !== 'End') return
  const target = event.target
  if (!(target instanceof Element)) return
  const list = target.closest('[role="listbox"]')
  if (!(list instanceof HTMLElement)) return
  const key = keyForListbox(list)
  if (key === undefined) return
  event.preventDefault()
  event.stopPropagation()
  const baseIndex = event.key === 'Home' ? 0 : COLUMN_COUNTS[key] - 1
  applySelection(key, COLUMN_MIDDLE_COPIES[key], baseIndex)
}

function setSelectedValue(key: ColumnKey, value: string): void {
  if (selectedValues.value[key] === value) return
  selectedValues.value = { ...selectedValues.value, [key]: value }
}

function clearRecenterTimer(key: ColumnKey): void {
  const timer = recenterTimers.get(key)
  if (timer === undefined) return
  clearTimeout(timer)
  recenterTimers.delete(key)
}

function scheduleRecenter(key: ColumnKey): void {
  clearRecenterTimer(key)
  const timer = setTimeout(() => {
    recenterTimers.delete(key)
    recenterColumn(key)
  }, RECENTER_DELAY_MS)
  recenterTimers.set(key, timer)
}

function updateColumnVisuals(el: HTMLElement): void {
  const items = el.querySelectorAll<HTMLElement>('.reminder-time-option')
  if (items.length === 0) return
  const center = el.scrollTop / WHEEL_ROW_HEIGHT
  const first = Math.max(0, Math.floor(center) - VISIBLE_MARGIN)
  const last = Math.min(items.length - 1, Math.ceil(center) + VISIBLE_MARGIN)
  for (let index = first; index <= last; index += 1) {
    const item = items[index]
    if (!item) continue
    const offset = index - center
    const style = wheelRowStyle(offset)
    item.style.opacity = String(style.opacity)
    item.style.filter = style.blur < BLUR_VISIBLE_THRESHOLD ? '' : `blur(${style.blur}px)`
    item.style.transform =
      Math.abs(offset) < ROTATION_VISIBLE_THRESHOLD
        ? ''
        : `perspective(${PERSPECTIVE_PX}px) rotateX(${style.rotation}deg)`
  }
}

function normalizeScrolledColumn(key: ColumnKey, el: HTMLElement): boolean {
  const count = COLUMN_COUNTS[key]
  const copies = COLUMN_COPIES[key]
  if (copies <= 1) return false
  const middleCopy = COLUMN_MIDDLE_COPIES[key]
  const raw = clampIndex(Math.round(el.scrollTop / WHEEL_ROW_HEIGHT), count * copies - 1)
  const copy = Math.floor(raw / count)
  if (copy === middleCopy) return false
  const baseIndex = baseIndexFromRendered(count, raw)
  el.scrollTop += (middleCopy - copy) * count * WHEEL_ROW_HEIGHT
  setSelectedValue(key, middleRenderedValue(key, baseIndex))
  updateColumnVisuals(el)
  return true
}

function recenterColumn(key: ColumnKey): void {
  const el = listboxEls.get(key)
  if (!el) return
  const count = COLUMN_COUNTS[key]
  const copies = COLUMN_COPIES[key]
  const raw = clampIndex(Math.round(el.scrollTop / WHEEL_ROW_HEIGHT), count * copies - 1)
  const selected = decodeRenderedValue(selectedValues.value[key], count, copies)
  const baseIndex = selected?.baseIndex ?? baseIndexFromRendered(count, raw)
  const middle = middleRenderedIndex(count, baseIndex, copies)
  if (raw !== middle) {
    el.scrollTop = middle * WHEEL_ROW_HEIGHT
    updateColumnVisuals(el)
  }
  const value = middleRenderedValue(key, baseIndex)
  if (selectedValues.value[key] !== value) {
    selectedValues.value = { ...selectedValues.value, [key]: value }
  }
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

function applySelection(key: ColumnKey, copy: number, baseIndex: number): void {
  setSelectedValue(key, encodeRenderedValue(copy, baseIndex))
  if (copy !== COLUMN_MIDDLE_COPIES[key]) scheduleRecenter(key)
  emitLogicalChange(key, baseIndex)
}

function onListboxChange(key: ColumnKey, value: string | null | undefined): void {
  if (value === null || value === undefined) return
  const decoded = decodeRenderedValue(value, COLUMN_COUNTS[key], COLUMN_COPIES[key])
  if (decoded === null) return
  applySelection(key, decoded.copy, decoded.baseIndex)
}

function onPickerSelect(key: ColumnKey, renderedIndex: number): void {
  const count = COLUMN_COUNTS[key]
  const copies = COLUMN_COPIES[key]
  if (!Number.isInteger(renderedIndex) || renderedIndex < 0 || renderedIndex >= count * copies) {
    return
  }
  const copy = Math.floor(renderedIndex / count)
  const baseIndex = baseIndexFromRendered(count, renderedIndex)
  applySelection(key, copy, baseIndex)
}

function onColumnScroll(key: ColumnKey): void {
  if (pendingFrames.has(key)) return
  const frame = requestAnimationFrame(() => {
    pendingFrames.delete(key)
    const el = listboxEls.get(key)
    if (!el) return
    if (!normalizeScrolledColumn(key, el)) updateColumnVisuals(el)
  })
  pendingFrames.set(key, frame)
}

function attachColumnListeners(key: ColumnKey, list: HTMLElement): void {
  const handler = () => onColumnScroll(key)
  list.addEventListener('scroll', handler, { passive: true })
  columnCleanups.push(() => list.removeEventListener('scroll', handler))
}

watch(
  () => model.value,
  (value) => {
    const parts = parseReminderTime(value)
    const next = { ...selectedValues.value }
    let changed = false
    for (const key of COLUMN_KEYS) {
      const baseIndex = baseIndexFor(key, parts)
      const current = decodeRenderedValue(next[key], COLUMN_COUNTS[key], COLUMN_COPIES[key])
      if (current !== null && current.baseIndex === baseIndex) continue
      next[key] = middleRenderedValue(key, baseIndex)
      changed = true
    }
    if (changed) selectedValues.value = next
  },
)

onMounted(() => {
  window.addEventListener('keydown', onWindowKeydown, true)
  window.addEventListener('pointerdown', onWindowPointer, true)
  window.addEventListener('touchstart', onWindowPointer, { capture: true, passive: true })
  const parts = parseReminderTime(model.value)
  for (const key of COLUMN_KEYS) {
    const holder = columnHolders.get(key)
    if (!holder) continue
    const list = holder.querySelector<HTMLElement>('[role="listbox"]')
    if (!list) continue
    listboxEls.set(key, list)
    const baseIndex = baseIndexFor(key, parts)
    const middle = middleRenderedIndex(COLUMN_COUNTS[key], baseIndex, COLUMN_COPIES[key])
    list.scrollTop = middle * WHEEL_ROW_HEIGHT
    attachColumnListeners(key, list)
    pickerCleanups.push(
      bindScrollPicker(list, {
        onSelect: (renderedIndex) => onPickerSelect(key, renderedIndex),
      }),
    )
    updateColumnVisuals(list)
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onWindowKeydown, true)
  window.removeEventListener('pointerdown', onWindowPointer, true)
  window.removeEventListener('touchstart', onWindowPointer, true)
  for (const cleanup of pickerCleanups) cleanup()
  pickerCleanups.length = 0
  for (const cleanup of columnCleanups) cleanup()
  columnCleanups.length = 0
  for (const timer of recenterTimers.values()) clearTimeout(timer)
  recenterTimers.clear()
  for (const frame of pendingFrames.values()) cancelAnimationFrame(frame)
  pendingFrames.clear()
  listboxEls.clear()
  columnHolders.clear()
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
      :ref="columnRefSetters[column.key]"
      class="reminder-time-frame"
      :class="COLUMN_WIDTH_CLASS[column.key]"
    >
      <Listbox
        class="reminder-time-column"
        :keep-in-view="false"
        :aria-label="column.label"
        :model-value="selectedValues[column.key]"
        @update:model-value="onListboxChange(column.key, $event)"
      >
        <ListboxItem
          v-for="option in column.options"
          :key="option.value"
          class="reminder-time-option"
          :value="option.value"
          :aria-hidden="option.isMiddle ? undefined : 'true'"
        >
          {{ option.label }}
        </ListboxItem>
      </Listbox>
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
  border-radius: 12px;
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
  width: 72px;
}

.reminder-time-frame-hour {
  width: 64px;
}

.reminder-time-frame-minute {
  width: 72px;
}

:deep(.reminder-time-column) {
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: var(--wheel-height);
  padding-top: var(--wheel-inset);
  padding-bottom: var(--wheel-inset);
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  overscroll-behavior: contain;
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  outline: none;
}

:deep(.reminder-time-column::-webkit-scrollbar) {
  display: none;
}

:deep(.reminder-time-option) {
  height: var(--wheel-row-height);
  line-height: var(--wheel-row-height);
  scroll-snap-align: center;
  text-align: center;
  white-space: nowrap;
  font-size: 1.25rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
  user-select: none;
  -webkit-user-select: none;
  outline: none;
  cursor: pointer;
}
</style>
