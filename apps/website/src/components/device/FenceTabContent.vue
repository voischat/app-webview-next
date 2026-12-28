<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Frequency } from '~/api/device'
import FormFieldError from '~/components/FormFieldError.vue'
import { MAX_RADIUS, MIN_RADIUS, RADIUS_STEP, type FenceEditor } from '~/composables/useFenceEditor'
import { FENCE_ALERT_LABELS } from '~/utils/frequency-setting'
import { MAX_NAME_LENGTH } from '~/utils/field-schema'

const props = withDefaults(
  defineProps<{
    editor: FenceEditor
    canEdit?: boolean
    alertMode?: Frequency | null
  }>(),
  { canEdit: true, alertMode: null },
)

const emit = defineEmits<{
  edit: []
  navigate: []
  alertSetting: []
}>()

const { t } = useI18n({ useScope: 'global' })

const radiusInput = useTemplateRef<HTMLInputElement>('radiusInput')
const nameInput = useTemplateRef<HTMLInputElement>('nameInput')

watch(
  () => props.editor.editing.value,
  async (editing) => {
    if (!editing) return
    await nextTick()
    const active = document.activeElement
    if (
      (active === nameInput.value || active === radiusInput.value) &&
      active instanceof HTMLElement
    ) {
      active.blur()
    }
  },
  { immediate: true },
)
</script>

<template>
  <template v-if="editor.editing.value">
    <div class="mt-2 flex items-center">
      <button
        type="button"
        class="press h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
        aria-label="-50"
        @click="editor.stepRadius(-RADIUS_STEP)"
      >
        −
      </button>
      <span class="ml-3 flex-none text-small text-text-secondary">
        {{ t('device.fenceRadiusValue', { n: MIN_RADIUS }) }}
      </span>
      <input
        ref="radiusInput"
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
        class="press h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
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
        ref="nameInput"
        v-model="editor.data.value.name"
        type="text"
        class="ml-3 min-w-0 flex-1 bg-transparent text-right text-body outline-none placeholder:text-text-secondary"
        :maxlength="MAX_NAME_LENGTH"
        :placeholder="t('device.fenceNamePlaceholder')"
        :aria-label="t('device.fenceName')"
        @input="editor.validateField('name')"
      />
    </label>
    <FormFieldError :message="editor.errors.value.name || editor.submitError.value" />

    <button
      v-if="canEdit"
      type="button"
      class="press mt-3 min-h-12 flex w-full items-center justify-between rounded-standard bg-surface-muted px-4 text-left"
      @click="emit('alertSetting')"
    >
      <span class="text-2nd-body">{{ t('device.fenceAlertSetting') }}</span>
      <span class="flex items-center text-2nd-body text-text-secondary">
        {{ alertMode ? t(FENCE_ALERT_LABELS[alertMode]) : '' }}
        <span class="i-ph-caret-right ml-1" aria-hidden="true" />
      </span>
    </button>

    <div v-if="editor.fence.value || editor.pending.value" class="mt-3 flex space-x-3">
      <button
        type="button"
        class="press h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium disabled:opacity-60"
        :disabled="editor.saveMutation.isLoading.value || editor.removeMutation.isLoading.value"
        @click="editor.cancelEdit"
      >
        {{ t('modal.cancel') }}
      </button>
      <button
        type="button"
        class="press h-12 flex-1 rounded-button bg-primary text-primary-text text-header font-medium disabled:bg-primary-disabled disabled:text-primary-disabled-text"
        :disabled="editor.saveMutation.isLoading.value || !editor.dirty.value"
        @click="editor.save"
      >
        {{ editor.saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
      </button>
    </div>
    <button
      v-else
      type="button"
      class="mt-3 btn-primary"
      :disabled="editor.saveMutation.isLoading.value || !editor.dirty.value"
      @click="editor.save"
    >
      {{ editor.saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
    </button>

    <button
      v-if="editor.fence.value"
      type="button"
      class="mt-3 btn-danger"
      :disabled="editor.removeMutation.isLoading.value || editor.saveMutation.isLoading.value"
      @click="editor.askRemoveFence"
    >
      {{ t('device.fenceDelete') }}
    </button>
  </template>
  <template v-else>
    <button
      v-if="canEdit"
      type="button"
      class="press mt-3 min-h-12 flex w-full items-center justify-between rounded-standard bg-surface-muted px-4 text-left"
      @click="emit('alertSetting')"
    >
      <span class="text-2nd-body">{{ t('device.fenceAlertSetting') }}</span>
      <span class="flex items-center text-2nd-body text-text-secondary">
        {{ alertMode ? t(FENCE_ALERT_LABELS[alertMode]) : '' }}
        <span class="i-ph-caret-right ml-1" aria-hidden="true" />
      </span>
    </button>
    <div class="mt-3 flex space-x-3">
      <button
        v-if="canEdit"
        type="button"
        class="press h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium"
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
    </div>
  </template>
</template>
