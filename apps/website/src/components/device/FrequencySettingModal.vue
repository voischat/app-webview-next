<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseModal from '~/components/BaseModal.vue'
import FrequencySettingPanel from '~/components/device/FrequencySettingPanel.vue'
import type { FrequencySettingConfig } from '~/utils/frequency-setting'

defineProps<{
  deviceId: number | null
  config: FrequencySettingConfig
}>()

const emit = defineEmits<{
  cancel: []
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <BaseModal :title="t(config.ariaLabelKey)" @cancel="emit('cancel')">
    <FrequencySettingPanel :device-id="deviceId" :config="config" />
    <template #footer>
      <div class="flex">
        <button
          type="button"
          class="modal-action bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
          @click="emit('cancel')"
        >
          {{ t('modal.cancel') }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
