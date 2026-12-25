<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BaseModal from '~/components/BaseModal.vue'
import TrackSettingPanel from '~/components/device/TrackSettingPanel.vue'

defineProps<{
  deviceId: number | null
}>()

const emit = defineEmits<{
  cancel: []
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <BaseModal :title="t('device.trackSetting')" @cancel="emit('cancel')">
    <TrackSettingPanel :device-id="deviceId" />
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
