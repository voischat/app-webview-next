<script setup lang="ts" generic="T">
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, shallowRef, watch, type VNode } from 'vue'
import { useListReveal } from '~/composables/useListReveal'

interface VirtualRange {
  start: number
  end: number
}

interface VirtualRow {
  index: number
  key: string | number
  item: T
}

interface WrapperStyle {
  height: string
  marginBottom?: string
  '--reveal-delay'?: string
}

const props = withDefaults(
  defineProps<{
    items: readonly T[]
    itemHeight: number
    gap?: number
    overscan?: number
    threshold?: number
    as?: string
    itemAs?: string
    itemKey?: (item: T, index: number) => string | number
    reveal?: boolean
  }>(),
  {
    gap: 0,
    overscan: 4,
    threshold: 60,
    as: 'div',
    itemAs: 'div',
    reveal: true,
  },
)

defineSlots<{
  default?: (props: { item: T; index: number }) => VNode[]
}>()

const rootRef = shallowRef<HTMLElement | null>(null)
const { revealing, revealStyle } = useListReveal(() => (props.reveal ? props.items : []))

const stride = computed(() => props.itemHeight + props.gap)

function virtualizes(): boolean {
  return props.items.length > props.threshold && stride.value > 0
}

function computeRange(): VirtualRange {
  const length = props.items.length
  if (!virtualizes()) return { start: 0, end: length }
  const viewTop = window.scrollY
  const root = rootRef.value
  const rootTop = root ? root.getBoundingClientRect().top + viewTop : viewTop
  const bandTop = viewTop - rootTop
  const bandBottom = bandTop + window.innerHeight
  const first = Math.floor(bandTop / stride.value)
  const last = Math.ceil(bandBottom / stride.value)
  const overscan = Math.max(0, props.overscan)
  const start = Math.min(Math.max(first - overscan, 0), Math.max(length - 1, 0))
  const end = Math.min(Math.max(last + overscan, start), length)
  return { start, end }
}

const range = shallowRef<VirtualRange>(computeRange())

const visibleWindow = computed<VirtualRange>(() => {
  const length = props.items.length
  if (!virtualizes()) return { start: 0, end: length }
  const start = Math.min(Math.max(range.value.start, 0), Math.max(length - 1, 0))
  const end = Math.min(Math.max(range.value.end, start), length)
  return { start, end }
})

const rows = computed<VirtualRow[]>(() => {
  const { start, end } = visibleWindow.value
  const result: VirtualRow[] = []
  for (let index = start; index < end; index += 1) {
    const item = props.items[index]
    result.push({
      index,
      key: props.itemKey ? props.itemKey(item, index) : index,
      item,
    })
  }
  return result
})

const topSpacerHeight = computed(() => {
  if (!virtualizes()) return 0
  return visibleWindow.value.start * stride.value
})

const bottomSpacerHeight = computed(() => {
  const length = props.items.length
  const end = visibleWindow.value.end
  if (!virtualizes() || end >= length) return 0
  return (length - end) * stride.value - props.gap
})

function wrapperStyle(index: number): WrapperStyle {
  const style: WrapperStyle = { height: `${props.itemHeight}px` }
  if (props.gap > 0 && index < props.items.length - 1) {
    style.marginBottom = `${props.gap}px`
  }
  if (props.reveal) {
    Object.assign(style, revealStyle(index))
  }
  return style
}

function updateRange(): void {
  const next = computeRange()
  if (next.start === range.value.start && next.end === range.value.end) return
  range.value = next
}

onMounted(updateRange)

useEventListener(window, 'scroll', updateRange, { passive: true })
useEventListener(window, 'resize', updateRange, { passive: true })

watch(
  [
    () => props.items,
    () => props.items.length,
    () => props.itemHeight,
    () => props.gap,
    () => props.threshold,
    () => props.overscan,
  ],
  updateRange,
  { flush: 'post' },
)
</script>

<template>
  <component :is="as" ref="rootRef" :class="{ 'list-reveal': revealing }">
    <component
      :is="itemAs"
      v-if="topSpacerHeight > 0"
      aria-hidden="true"
      :style="{ height: `${topSpacerHeight}px` }"
    />
    <component :is="itemAs" v-for="row in rows" :key="row.key" :style="wrapperStyle(row.index)">
      <slot :item="row.item" :index="row.index" />
    </component>
    <component
      :is="itemAs"
      v-if="bottomSpacerHeight > 0"
      aria-hidden="true"
      :style="{ height: `${bottomSpacerHeight}px` }"
    />
  </component>
</template>
