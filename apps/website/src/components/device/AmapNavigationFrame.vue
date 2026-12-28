<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import PageHeader from '~/components/PageHeader.vue'

defineProps<{ url: string }>()

const emit = defineEmits<{
  close: []
}>()

const { t } = useI18n({ useScope: 'global' })
</script>

<template>
  <div class="fixed inset-0 z-50 flex flex-col bg-surface text-text-primary">
    <PageHeader :title="t('device.navigateTo')" @back="emit('close')" />
    <iframe :src="url" class="flex-1 w-full border-none" />
  </div>
</template>
