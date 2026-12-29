<script setup lang="ts">
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import BaseDrawer from '~/components/BaseDrawer.vue'

const props = defineProps<{
  tabs: { key: string; label: string }[]
  active: string
  title?: string
  address: string
  addressPending: boolean
  rows: { label: string; value: string }[]
  step?: { index: number; count: number } | null
  hidden?: boolean
}>()

const collapsed = defineModel<boolean>('collapsed', { default: false })

const emit = defineEmits<{
  select: [key: string]
  previous: []
  next: []
}>()

const { t } = useI18n({ useScope: 'global' })

const activeLabel = computed(() => props.tabs.find((tab) => tab.key === props.active)?.label ?? '')
const hasTabs = computed(() => props.tabs.length > 1)
const keysSignature = computed(() => props.tabs.map((tab) => tab.key).join('|'))

const panelId = useId()
const tablist = useTemplateRef<HTMLElement>('tablist')
const pill = useTemplateRef<HTMLElement>('pill')

function tabId(key: string): string {
  return `${panelId}-tab-${key}`
}

function onTablistKeydown(event: KeyboardEvent): void {
  const keys = props.tabs.map((tab) => tab.key)
  const current = keys.indexOf(props.active)
  let next = current
  if (event.key === 'ArrowRight') next = (current + 1) % keys.length
  else if (event.key === 'ArrowLeft') next = (current - 1 + keys.length) % keys.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = keys.length - 1
  else return
  event.preventDefault()
  const key = keys[next]
  if (key === undefined || key === props.active) return
  emit('select', key)
  void nextTick(() => document.getElementById(tabId(key))?.focus())
}

watch(
  () => [props.active, tablist.value],
  async () => {
    if (!hasTabs.value) return
    await nextTick()
    const list = tablist.value
    const tab = document.getElementById(tabId(props.active))
    if (!list || !tab) return
    const left = tab.offsetLeft
    const right = left + tab.offsetWidth
    if (left < list.scrollLeft) list.scrollLeft = left
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth
  },
  { immediate: true, flush: 'post' },
)

const backward = shallowRef(false)
watch(
  () => props.active,
  (active, previous) => {
    const next = props.tabs.findIndex((tab) => tab.key === active)
    const prior = props.tabs.findIndex((tab) => tab.key === previous)
    if (next >= 0 && prior >= 0) backward.value = next < prior
  },
)

interface PillRect {
  left: number
  width: number
}

const lastRect = shallowRef<PillRect | null>(null)
let placedSignature: string | null = null
let mustSnap = false
let running: Animation | null = null

function easeOutToken(): string {
  const token = getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim()
  return token || 'cubic-bezier(0.23, 1, 0.32, 1)'
}

function measureActiveTab(): PillRect | null {
  const tab = document.getElementById(tabId(props.active))
  const width = tab?.offsetWidth ?? 0
  if (!tab || width <= 0) return null
  return { left: tab.offsetLeft, width }
}

function currentVisualRect(node: HTMLElement): PillRect {
  const base = { left: node.offsetLeft, width: node.offsetWidth }
  const match = /^matrix\(([^)]+)\)$/.exec(getComputedStyle(node).transform)
  const values = match?.[1]?.split(',').map((value) => Number.parseFloat(value)) ?? []
  const scaleX = values[0]
  const translateX = values[4]
  if (scaleX === undefined || translateX === undefined) return base
  if (!Number.isFinite(scaleX) || !Number.isFinite(translateX)) return base
  return { left: base.left + translateX, width: base.width * scaleX }
}

function placePill(): void {
  const target = measureActiveTab()
  const node = pill.value
  if (!target || !node) return
  const from = running ? currentVisualRect(node) : lastRect.value
  running?.cancel()
  running = null
  node.style.left = `${target.left}px`
  node.style.width = `${target.width}px`
  const signature = keysSignature.value
  const moved = from != null && (from.left !== target.left || from.width !== target.width)
  if (
    from &&
    moved &&
    !mustSnap &&
    signature === placedSignature &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    const animation = node.animate(
      [
        {
          transform: `translateX(${from.left - target.left}px) scaleX(${from.width / target.width})`,
        },
        { transform: 'translateX(0px) scaleX(1)' },
      ],
      { duration: 200, easing: easeOutToken(), fill: 'both' },
    )
    animation.onfinish = () => {
      running = null
      node.style.transform = ''
    }
    running = animation
  }
  lastRect.value = target
  placedSignature = signature
  mustSnap = false
}

watch([tablist, () => props.active, keysSignature], () => placePill(), { flush: 'post' })

useResizeObserver(tablist, () => {
  mustSnap = true
  placePill()
})

watch([collapsed, () => props.hidden], () => {
  running?.cancel()
  running = null
})
</script>

<template>
  <BaseDrawer v-model:collapsed="collapsed" :label="activeLabel" :hidden="hidden">
    <div class="max-h-[70vh] overflow-y-auto overscroll-contain px-4 pb-4">
      <div
        v-if="hasTabs"
        ref="tablist"
        role="tablist"
        :aria-label="t('device.coordinateTypes')"
        class="map-point-tabs relative mb-3 flex space-x-1 overflow-x-auto"
        @keydown="onTablistKeydown"
      >
        <span
          ref="pill"
          aria-hidden="true"
          class="map-point-tab-pill absolute top-0 h-full rounded-full bg-primary"
        />
        <button
          v-for="tab in tabs"
          :id="tabId(tab.key)"
          :key="tab.key"
          type="button"
          role="tab"
          :aria-selected="tab.key === active"
          :aria-controls="panelId"
          :tabindex="tab.key === active ? 0 : -1"
          class="chip flex-none whitespace-nowrap"
          :class="tab.key === active ? 'chip-selected' : 'chip-unselected'"
          @click="emit('select', tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <div
        :id="hasTabs ? panelId : undefined"
        :role="hasTabs ? 'tabpanel' : undefined"
        :aria-labelledby="hasTabs ? tabId(active) : undefined"
      >
        <Transition :name="backward ? 'tab-backward' : 'tab-forward'" mode="out-in">
          <div :key="active">
            <p
              v-if="title || (step && step.count > 1)"
              class="min-h-8 flex items-center text-small text-text-secondary"
            >
              <span v-if="title">{{ title }}</span>
              <span v-if="step && step.count > 1" class="ml-2 tabular-nums"
                >{{ step.index + 1 }}/{{ step.count }}</span
              >
            </p>

            <p
              class="min-h-12 break-words text-body font-medium"
              aria-live="polite"
              :aria-busy="addressPending"
            >
              <span
                v-if="addressPending"
                class="flex flex-col"
                data-address-skeleton
                aria-hidden="true"
              >
                <span class="min-h-6 flex items-center">
                  <span class="h-3.5 w-[70%] rounded-standard bg-surface-muted" />
                </span>
                <span class="min-h-6 flex items-center">
                  <span class="h-3.5 w-[40%] rounded-standard bg-surface-muted" />
                </span>
              </span>
              <template v-else>{{ address }}</template>
            </p>

            <dl class="mt-2 space-y-1 text-small">
              <div v-for="row in rows" :key="row.label" class="flex justify-between">
                <dt class="text-text-secondary">{{ row.label }}</dt>
                <dd class="text-right font-medium">{{ row.value }}</dd>
              </div>
            </dl>

            <slot />

            <div v-if="step && step.count > 1" class="mt-3 flex space-x-3">
              <button
                type="button"
                class="press h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
                :disabled="step.index === 0"
                @click="emit('previous')"
              >
                <span class="i-ph-caret-left text-lg" aria-hidden="true" />
                <span class="ml-1">{{ t('device.previousPoint') }}</span>
              </button>
              <button
                type="button"
                class="press h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
                :disabled="step.index === step.count - 1"
                @click="emit('next')"
              >
                <span class="ml-1">{{ t('device.nextPoint') }}</span>
                <span class="i-ph-caret-right text-lg" aria-hidden="true" />
              </button>
            </div>

            <div v-if="$slots.actions" class="mt-3 flex space-x-3">
              <slot name="actions" />
            </div>
          </div>
        </Transition>
      </div>
    </div>
  </BaseDrawer>
</template>

<style scoped>
.map-point-tabs {
  scrollbar-width: none;
}
.map-point-tabs::-webkit-scrollbar {
  display: none;
}
.map-point-tabs .chip {
  position: relative;
  padding-left: calc(9 * var(--ui-unit));
  padding-right: calc(9 * var(--ui-unit));
  background-color: transparent;
}
.map-point-tab-pill {
  pointer-events: none;
  transform-origin: left;
}

.tab-forward-enter-active,
.tab-backward-enter-active {
  transition:
    opacity 200ms var(--ease-out),
    transform 200ms var(--ease-out);
}
.tab-forward-leave-active,
.tab-backward-leave-active {
  transition:
    opacity 140ms var(--ease-out),
    transform 140ms var(--ease-out);
}
.tab-forward-enter-from {
  opacity: 0;
  transform: translateX(16px);
}
.tab-backward-enter-from {
  opacity: 0;
  transform: translateX(-16px);
}
.tab-forward-leave-to {
  opacity: 0;
  transform: translateX(-12px);
}
.tab-backward-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

@media (prefers-reduced-motion: reduce) {
  .tab-forward-enter-active,
  .tab-backward-enter-active {
    transition: opacity 200ms var(--ease-out);
  }
  .tab-forward-leave-active,
  .tab-backward-leave-active {
    transition: opacity 140ms var(--ease-out);
  }
  .tab-forward-enter-from,
  .tab-backward-enter-from,
  .tab-forward-leave-to,
  .tab-backward-leave-to {
    transform: none;
  }
}
</style>
