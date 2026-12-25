<script setup lang="ts">
import { computed, nextTick, useId, useTemplateRef, watch } from 'vue'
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

const pressFeedback =
  'transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none'

const activeLabel = computed(() => props.tabs.find((tab) => tab.key === props.active)?.label ?? '')
const hasTabs = computed(() => props.tabs.length > 1)

const panelId = useId()
const tablist = useTemplateRef<HTMLElement>('tablist')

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
    list.scrollLeft = Math.max(0, tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2)
  },
  { immediate: true, flush: 'post' },
)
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
            class="h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
            :class="pressFeedback"
            :disabled="step.index === 0"
            @click="emit('previous')"
          >
            <span class="i-ph-caret-left text-lg" aria-hidden="true" />
            <span class="ml-1">{{ t('device.previousPoint') }}</span>
          </button>
          <button
            type="button"
            class="h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
            :class="pressFeedback"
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
  padding-left: 0.5rem;
  padding-right: 0.5rem;
}
</style>
