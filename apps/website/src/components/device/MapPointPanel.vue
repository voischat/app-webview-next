<script setup lang="ts">
import { computed, nextTick, useId } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  /** Coordinate types this panel can switch between; one hides the chip row. */
  tabs: { key: string; label: string }[]
  active: string
  /** The subject's time, when it has one. */
  title?: string
  address: string
  addressPending: boolean
  rows: { label: string; value: string }[]
  /** Where the subject sits in a multi-point type, e.g. SOS 2/5. */
  step?: { index: number; count: number } | null
}>()

const emit = defineEmits<{
  select: [key: string]
  close: []
  previous: []
  next: []
}>()

const { t } = useI18n({ useScope: 'global' })

const activeLabel = computed(() => props.tabs.find((tab) => tab.key === props.active)?.label ?? '')
const hasTabs = computed(() => props.tabs.length > 1)

const panelId = useId()

function tabId(key: string): string {
  return `${panelId}-tab-${key}`
}

/** Arrow and Home/End move the selected tab, as the tablist pattern expects. */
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
</script>

<template>
  <section
    class="map-point-panel max-h-[60%] absolute left-4 right-4 z-20 overflow-y-auto rounded-large bg-surface-elevated p-4 shadow-xl"
    role="region"
    :aria-label="activeLabel"
  >
    <div
      v-if="hasTabs"
      role="tablist"
      :aria-label="t('device.coordinateTypes')"
      class="mb-3 flex space-x-2 overflow-x-auto"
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
      <div class="flex items-center">
        <p class="min-w-0 flex-1 text-small text-text-secondary">
          <span v-if="title">{{ title }}</span>
          <span v-if="step" class="ml-2">{{ step.index + 1 }}/{{ step.count }}</span>
        </p>
        <button
          type="button"
          class="h-11 w-11 flex flex-none items-center justify-center rounded-full text-text-secondary focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-label="t('modal.close')"
          @click="emit('close')"
        >
          <span class="i-ph-x text-lg" aria-hidden="true" />
        </button>
      </div>

      <p
        class="min-h-6 break-words text-body font-medium"
        aria-live="polite"
        :aria-busy="addressPending"
      >
        <!-- Skeleton: two bars sized like a typical two-line address, so the
           panel does not jump when the resolved text lands. -->
        <span v-if="addressPending" class="flex flex-col" data-address-skeleton aria-hidden="true">
          <span class="h-3.5 w-[70%] rounded-standard bg-surface-muted animate-pulse" />
          <span class="mt-2 h-3.5 w-[40%] rounded-standard bg-surface-muted animate-pulse" />
        </span>
        <template v-else>{{ address }}</template>
      </p>

      <dl class="mt-2 space-y-1 text-small">
        <div v-for="row in rows" :key="row.label" class="flex justify-between">
          <dt class="text-text-secondary">{{ row.label }}</dt>
          <dd class="text-right font-medium">{{ row.value }}</dd>
        </div>
      </dl>

      <div v-if="step && step.count > 1" class="mt-3 flex space-x-3">
        <button
          type="button"
          class="h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
          :disabled="step.index === 0"
          @click="emit('previous')"
        >
          <span class="i-ph-caret-left text-lg" aria-hidden="true" />
          <span class="ml-1">{{ t('device.previousPoint') }}</span>
        </button>
        <button
          type="button"
          class="h-12 flex-1 flex items-center justify-center rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-50"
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
  </section>
</template>

<style scoped>
.map-point-panel {
  bottom: calc(env(safe-area-inset-bottom, 0px) + 1rem);
}
</style>
