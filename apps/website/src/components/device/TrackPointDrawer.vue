<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import BaseDrawer from '~/components/BaseDrawer.vue'
import { useListReveal } from '~/composables/useListReveal'
import { formatTrackPoint, formatTrackTime, type TrackMapPoint } from '~/utils/geo/track'
import { uiScale } from '~/utils/ui-unit'

const props = defineProps<{
  points: TrackMapPoint[]
  selectedIndex: number | null
  dateLabel: string
}>()

const open = defineModel<boolean>('open', { required: true })
const collapsed = defineModel<boolean>('collapsed', { default: false })

const emit = defineEmits<{
  select: [index: number]
}>()

const ROW_HEIGHT = 63
const FULL_RENDER_LIMIT = 200
const WINDOW_MIN_ROWS = 80
const WINDOW_OVERSCAN_ROWS = 20

const { locale, t } = useI18n({ useScope: 'global' })
const scroller = useTemplateRef<HTMLElement>('scroller')
const { width: viewportWidth } = useWindowSize()
const rowHeight = computed(() => ROW_HEIGHT * uiScale(viewportWidth.value))

interface PointRow {
  index: number
  time: string
  coordinates: string
}

const rows = computed<PointRow[]>(() =>
  props.points.map((point, index) => ({
    index,
    time: formatTrackTime(point.time),
    coordinates: formatTrackPoint(point),
  })),
)

const { revealing, revealStyle } = useListReveal(() => (open.value ? rows.value : []))

const countLabel = computed(() => {
  const count = rows.value.length
  const formatted = new Intl.NumberFormat(locale.value).format(count)
  return t('device.trackPointCount', { count: formatted }, count)
})

const fullRender = computed(() => rows.value.length <= FULL_RENDER_LIMIT)
const windowStart = shallowRef(-1)
const windowEnd = shallowRef(-1)

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

const renderedWindow = computed(() => {
  const total = rows.value.length
  if (fullRender.value) return { start: 0, end: total }
  if (windowStart.value >= 0 && windowEnd.value > windowStart.value) {
    return { start: windowStart.value, end: Math.min(windowEnd.value, total) }
  }
  const size = Math.min(total, WINDOW_MIN_ROWS)
  const focus = props.selectedIndex == null ? total - 1 : clamp(props.selectedIndex, 0, total - 1)
  const start = total === 0 ? 0 : clamp(focus - Math.floor(size / 2), 0, total - size)
  return { start, end: start + size }
})

const renderedRows = computed(() =>
  rows.value.slice(renderedWindow.value.start, renderedWindow.value.end),
)
const topSpacerHeight = computed(() => renderedWindow.value.start * rowHeight.value)
const bottomSpacerHeight = computed(
  () => Math.max(0, rows.value.length - renderedWindow.value.end) * rowHeight.value,
)

function showWindow(start: number, size: number): void {
  const total = rows.value.length
  const limit = Math.min(total, Math.max(1, size))
  const clampedStart = clamp(start, 0, Math.max(0, total - limit))
  windowStart.value = clampedStart
  windowEnd.value = Math.min(total, clampedStart + limit)
}

function revealIndex(index: number): void {
  if (fullRender.value) return
  const current = renderedWindow.value
  if (index >= current.start && index < current.end) return
  showWindow(index - Math.floor(WINDOW_MIN_ROWS / 2), WINDOW_MIN_ROWS)
}

function syncWindow(box: HTMLElement): void {
  if (fullRender.value) return
  const height = rowHeight.value
  const visible = Math.max(1, Math.ceil(box.clientHeight / height))
  const size = Math.max(WINDOW_MIN_ROWS, visible + WINDOW_OVERSCAN_ROWS * 2)
  const first = Math.floor(Math.max(0, box.scrollTop) / height)
  showWindow(first - WINDOW_OVERSCAN_ROWS, size)
}

function onScrollerScroll(): void {
  const box = scroller.value
  if (box) syncWindow(box)
}

function isRowInWindow(index: number): boolean {
  if (fullRender.value) return true
  const { start, end } = renderedWindow.value
  return index >= start && index < end
}

function centerRow(box: HTMLElement, target: HTMLElement): void {
  box.scrollTop = Math.max(0, target.offsetTop - (box.clientHeight - target.offsetHeight) / 2)
}

function revealRow(box: HTMLElement, target: HTMLElement): void {
  const top = target.offsetTop
  const bottom = top + target.offsetHeight
  if (top < box.scrollTop) box.scrollTop = top
  else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight
}

async function focusRow(index: number, center: boolean): Promise<void> {
  revealIndex(index)
  await nextTick()
  const box = scroller.value
  if (!box) return
  const target = box.querySelector<HTMLElement>(`[data-track-index="${index}"]`)
  if (!target) return
  if (center) centerRow(box, target)
  else revealRow(box, target)
  syncWindow(box)
}

watch(open, async (isOpen) => {
  if (!isOpen) return
  const count = rows.value.length
  if (count === 0) return
  const index = props.selectedIndex == null ? count - 1 : clamp(props.selectedIndex, 0, count - 1)
  await focusRow(index, true)
})

watch(
  () => props.selectedIndex,
  async (next) => {
    if (!open.value || next == null) return
    const count = rows.value.length
    if (count === 0) return
    const index = clamp(next, 0, count - 1)
    await focusRow(index, !isRowInWindow(index))
  },
)
</script>

<template>
  <Transition name="sheet">
    <BaseDrawer
      v-if="open"
      v-model:collapsed="collapsed"
      :label="t('device.trackPoints')"
      class="max-h-[70%]"
    >
      <header class="flex-none px-4 pb-2">
        <h2 class="truncate text-header font-semibold">{{ t('device.trackPoints') }}</h2>
        <p class="truncate text-small text-text-secondary">{{ dateLabel }} · {{ countLabel }}</p>
        <p class="sr-only">{{ t('device.trackPointListDescription') }}</p>
      </header>

      <div
        ref="scroller"
        class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
        @scroll.passive="onScrollerScroll"
      >
        <div>
          <ul v-if="rows.length" :class="{ 'list-reveal': revealing }">
            <li
              v-if="renderedWindow.start > 0"
              data-track-spacer="top"
              :style="{ height: `${topSpacerHeight}px` }"
              aria-hidden="true"
            />
            <li
              v-for="row in renderedRows"
              :key="row.index"
              :style="revealStyle(row.index - renderedWindow.start)"
            >
              <button
                type="button"
                data-track-row
                :data-track-index="row.index"
                class="min-h-14 w-full flex items-center justify-between px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
                :class="
                  row.index === selectedIndex
                    ? 'bg-surface-selected'
                    : 'bg-surface active:bg-surface-muted'
                "
                :aria-current="row.index === selectedIndex ? 'true' : undefined"
                @click="emit('select', row.index)"
              >
                <span class="text-body">{{ row.time }}</span>
                <span class="text-small text-text-secondary">{{ row.coordinates }}</span>
              </button>
            </li>
            <li
              v-if="renderedWindow.end < rows.length"
              data-track-spacer="bottom"
              :style="{ height: `${bottomSpacerHeight}px` }"
              aria-hidden="true"
            />
          </ul>
          <p v-else class="px-4 py-10 text-center text-2nd-body text-text-secondary" role="status">
            {{ t('device.noTrackForDate') }}
          </p>
        </div>
      </div>
    </BaseDrawer>
  </Transition>
</template>
