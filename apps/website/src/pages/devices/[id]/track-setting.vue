<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import TrackSettingPanel from '~/components/device/TrackSettingPanel.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'

const route = useRoute()
const { t } = useI18n({ useScope: 'global' })
const deviceId = computed(() => parseRouteParamId(route.params.id))
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.trackSetting')" />
    <main class="p-4">
      <TrackSettingPanel :device-id="deviceId" />
    </main>
  </div>
</template>
