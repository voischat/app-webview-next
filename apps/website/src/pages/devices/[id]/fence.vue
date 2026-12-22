<script setup lang="ts">
import { computed, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import FenceLocationDrawer from '~/components/device/FenceLocationDrawer.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { featureSupported } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { DEFAULT_CENTER, useFenceEditor, type FencePanelKey } from '~/composables/useFenceEditor'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { useToast } from '~/composables/useToast'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl } from '~/utils/geo/shared-points'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()

const deviceId = computed(() => parseRouteParamId(route.params.id))
const editor = useFenceEditor(deviceId, t)

const realtime = useRealtimeLocation({
  source: createPageLocationSource(DEFAULT_CENTER),
  immediate: true,
})
const myMarker = computed(() => {
  const fix = realtime.point.value
  return fix ? { lng: fix.longitude, lat: fix.latitude } : null
})

const meSubject = computed<MapSubject | null>(() => {
  const fix = realtime.point.value
  if (!fix) return null
  return {
    key: 'me',
    label: t('device.myLocation'),
    point: { lng: fix.longitude, lat: fix.latitude },
    rawLng: fix.longitude,
    rawLat: fix.latitude,
    accuracy: fix.accuracy,
    coordType: realtime.coordType.value === 'wgs84' ? 1 : 0,
  }
})

const meRows = computed(() => (meSubject.value ? subjectRows(meSubject.value, t) : []))

const selfStatus = useSelfLocationStatus(realtime, t)
const myTitle = selfStatus.titleText
const canRetryRealtime = selfStatus.canRetry

onMounted(() => {
  showToast(t('device.fencePickHint'), { type: 'info' })
})

const activePanel = shallowRef<FencePanelKey>('fence')
const panelCollapsed = shallowRef(false)

const drawer = useTemplateRef<InstanceType<typeof FenceLocationDrawer>>('drawer')
const panelBottomInset = computed(() => drawer.value?.bottomInset ?? 0)

watch(
  editor.fence,
  (stored) => {
    if (!stored) {
      if (activePanel.value === 'old') activePanel.value = 'fence'
      return
    }
    void editor.showAddress({ lng: stored.lng, lat: stored.lat })
  },
  { immediate: true },
)

watch(editor.pending, (value) => {
  if (!value && activePanel.value === 'old') activePanel.value = 'fence'
})

function selectPanel(key: string): void {
  if (key !== 'fence' && key !== 'old' && key !== 'me') return
  if (key === 'old' && !(editor.fence.value && editor.pending.value)) return
  activePanel.value = key
}

function openSelfPanel(): void {
  activePanel.value = 'me'
  panelCollapsed.value = false
}

const navigating = shallowRef(false)

async function navigateToFence(): Promise<void> {
  if (navigating.value) return
  const stored = editor.fence.value
  if (!stored) return
  const point = { lng: stored.lng, lat: stored.lat }
  navigating.value = true
  try {
    if (featureSupported('navigate-to') === true) {
      const result = await navigateTo({
        longitude: point.lng,
        latitude: point.lat,
        coordType: 'gcj02',
        name: stored.name || editor.oldAddress.value,
        address: editor.oldAddress.value,
      })
      if (result.ok) return
    }
    openExternalUrl(buildAmapNavigationUrl(point, myMarker.value))
  } finally {
    navigating.value = false
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.fenceTitle')" />

    <main class="map-viewport flex flex-col">
      <QueryState
        :status="editor.state.value.status"
        :error="editor.state.value.error"
        @retry="editor.reload()"
      >
        <div class="relative min-h-0 flex-1">
          <MapCanvas
            picker
            :center="editor.pending.value ?? editor.mapCenter.value"
            :me="myMarker"
            :fence="editor.preview.value"
            :fence-from="editor.fenceFrom.value"
            :fit-nonce="editor.fitNonce.value"
            :bottom-inset="panelBottomInset"
            @pick="editor.pickCenter"
            @my-location-click="openSelfPanel"
          />

          <FenceLocationDrawer
            ref="drawer"
            v-model:collapsed="panelCollapsed"
            :editor="editor"
            :active="activePanel"
            :me-tab="{
              title: myTitle,
              rows: meRows,
              canRetry: canRetryRealtime,
              retry: selfStatus.restart,
            }"
            @select="selectPanel"
            @edit="editor.editFence"
            @navigate="navigateToFence"
          />
        </div>
      </QueryState>
    </main>

    <BaseModal
      v-if="editor.deleteConfirmation.value"
      :title="t('device.fenceDelete')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="
        editor.removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')
      "
      :dismissible="!editor.removeMutation.isLoading.value"
      tone="danger"
      @cancel="editor.deleteConfirmation.value = false"
      @confirm="editor.removeFence"
    >
      <p>{{ t('device.fenceDeleteConfirm') }}</p>
      <FormFieldError :message="editor.removeError.value" />
    </BaseModal>
  </div>
</template>
