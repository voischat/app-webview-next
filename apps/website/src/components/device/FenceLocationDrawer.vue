<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import FormFieldError from '~/components/FormFieldError.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import {
  MAX_RADIUS,
  MIN_RADIUS,
  RADIUS_STEP,
  type FenceEditor,
  type FencePanelKey,
} from '~/composables/useFenceEditor'
import { MAX_NAME_LENGTH } from '~/utils/field-schema'

const DRAWER_PEEK = 44

interface FenceDrawerMeTab {
  title: string
  rows: { label: string; value: string }[]
  canRetry: boolean
  retry: () => void
}

const props = withDefaults(
  defineProps<{
    editor: FenceEditor
    active: FencePanelKey
    meTab?: FenceDrawerMeTab | null
    hidden?: boolean
    canEdit?: boolean
  }>(),
  { canEdit: true },
)

const emit = defineEmits<{
  select: [key: string]
  edit: []
  navigate: []
}>()

const collapsed = defineModel<boolean>('collapsed', { default: false })

const { t } = useI18n({ useScope: 'global' })

const panelRef = useTemplateRef<ComponentPublicInstance>('panel')
const panelEl = computed(() =>
  panelRef.value?.$el instanceof HTMLElement ? panelRef.value.$el : null,
)
const drawerHeight = shallowRef(0)
useResizeObserver(panelEl, () => {
  drawerHeight.value = panelEl.value ? Math.ceil(panelEl.value.getBoundingClientRect().height) : 0
})
const bottomInset = computed(() => (collapsed.value ? DRAWER_PEEK : drawerHeight.value) + 12)

defineExpose({ bottomInset })

const tabs = computed(() => {
  const tabs: { key: FencePanelKey; label: string }[] = [
    { key: 'fence', label: t('device.fenceLocation') },
  ]
  if (props.editor.fence.value && props.editor.pending.value) {
    tabs.push({ key: 'old', label: t('device.fenceOldLocation') })
  }
  if (props.meTab) tabs.push({ key: 'me', label: t('device.myLocation') })
  return tabs
})

const panelTitle = computed(() => (props.active === 'me' ? (props.meTab?.title ?? '') : ''))

const panelAddress = computed(() => {
  if (props.active === 'fence') {
    return props.editor.editing.value
      ? props.editor.centerText.value || t('device.fencePickHint')
      : props.editor.oldAddress.value
  }
  if (props.active === 'old') return props.editor.oldAddress.value
  return ''
})

const panelRows = computed(() => {
  if (props.active === 'fence' && props.editor.editing.value) return props.editor.fenceRows.value
  if (props.active === 'fence' || props.active === 'old') return props.editor.oldRows.value
  return props.meTab?.rows ?? []
})
</script>

<template>
  <MapPointPanel
    ref="panel"
    v-model:collapsed="collapsed"
    :tabs="tabs"
    :active="active"
    :hidden="hidden"
    :title="panelTitle"
    :address="panelAddress"
    :address-pending="false"
    :rows="panelRows"
    @select="emit('select', $event)"
  >
    <template v-if="active === 'fence' && editor.editing.value">
      <div class="mt-2 flex items-center">
        <button
          type="button"
          class="h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
          aria-label="-50"
          @click="editor.stepRadius(-RADIUS_STEP)"
        >
          −
        </button>
        <span class="ml-3 flex-none text-small text-text-secondary">
          {{ t('device.fenceRadiusValue', { n: MIN_RADIUS }) }}
        </span>
        <input
          v-model.number="editor.radius.value"
          type="range"
          :min="MIN_RADIUS"
          :max="MAX_RADIUS"
          :step="RADIUS_STEP"
          class="mx-3 min-w-0 flex-1 accent-primary"
          :aria-label="t('device.fenceRadius')"
        />
        <span class="mr-3 flex-none text-small text-text-secondary">
          {{ t('device.fenceRadiusValue', { n: MAX_RADIUS }) }}
        </span>
        <button
          type="button"
          class="h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
          aria-label="+50"
          @click="editor.stepRadius(RADIUS_STEP)"
        >
          +
        </button>
      </div>
      <label class="mt-2 min-h-12 flex items-center rounded-standard bg-surface-muted px-4">
        <span class="flex-none text-2nd-body text-text-secondary">
          {{ t('device.fenceName') }}
        </span>
        <input
          v-model="editor.data.value.name"
          type="text"
          class="ml-3 min-w-0 flex-1 bg-transparent text-right text-body outline-none placeholder:text-text-secondary"
          :maxlength="MAX_NAME_LENGTH"
          :placeholder="t('device.fenceNamePlaceholder')"
          :aria-label="t('device.fenceName')"
          @input="editor.validateField('name')"
        />
      </label>
      <FormFieldError :message="editor.errors.value.name" />

      <FormFieldError :message="editor.submitError.value" />
      <div v-if="editor.fence.value || editor.pending.value" class="mt-3 flex space-x-3">
        <button
          type="button"
          class="h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium"
          @click="editor.cancelEdit"
        >
          {{ t('modal.cancel') }}
        </button>
        <button
          type="button"
          class="h-12 flex-1 rounded-button bg-primary text-primary-text text-header font-medium disabled:bg-primary-disabled disabled:text-primary-disabled-text"
          :disabled="editor.saveMutation.isLoading.value"
          @click="editor.save"
        >
          {{ editor.saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
        </button>
      </div>
      <button
        v-else
        type="button"
        class="mt-3 btn-primary"
        :disabled="editor.saveMutation.isLoading.value"
        @click="editor.save"
      >
        {{ editor.saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
      </button>

      <button
        v-if="editor.fence.value"
        type="button"
        class="mt-3 btn-danger"
        :disabled="editor.removeMutation.isLoading.value"
        @click="editor.askRemoveFence"
      >
        {{ t('device.fenceDelete') }}
      </button>
    </template>
    <template v-if="active === 'fence' && !editor.editing.value" #actions>
      <button
        v-if="canEdit"
        type="button"
        class="h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium"
        @click="emit('edit')"
      >
        {{ t('device.edit') }}
      </button>
      <button
        type="button"
        class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
        @click="emit('navigate')"
      >
        {{ t('device.navigateTo') }}
      </button>
    </template>
    <template v-if="active === 'me' && meTab?.canRetry" #actions>
      <button
        type="button"
        class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
        @click="meTab.retry()"
      >
        {{ t('error.retry') }}
      </button>
    </template>
  </MapPointPanel>
</template>
