<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Frequency } from '~/api/device'
import FormFieldError from '~/components/FormFieldError.vue'
import type { FenceEditor } from '~/composables/useFenceEditor'
import { FENCE_ALERT_LABELS } from '~/utils/frequency-setting'

withDefaults(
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
</script>

<template>
  <template v-if="editor.editing.value">
    <FormFieldError
      v-if="editor.errors.value.name || editor.submitError.value"
      :message="editor.errors.value.name || editor.submitError.value"
    />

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
