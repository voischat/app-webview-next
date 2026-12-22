<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import {
  computed,
  nextTick,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import FenceLocationDrawer from '~/components/device/FenceLocationDrawer.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import MapRailButton from '~/components/device/MapRailButton.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import type { AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { useFenceEditor, type FencePanelKey } from '~/composables/useFenceEditor'
import { usePointAddress } from '~/composables/usePointAddress'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { useToast } from '~/composables/useToast'
import { featureSupported, probeFeatureSupport } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import { getDeviceDetail, getDeviceTrackMode, type TrackFrequency } from '~/api/device'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl, parseSharedPoints } from '~/utils/geo/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime } from '~/utils/geo/track'

type PanelKey = 'me' | 'device' | 'sos'
type PanelSelection = { key: PanelKey; index?: number }

const props = defineProps<{ fenceEntry?: boolean }>()

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()

void probeFeatureSupport()

const deviceId = computed(() => parseRouteParamId(route.params.id))

const editor = useFenceEditor(deviceId, t)

const { state: modeState } = useQuery({
  key: () => ['device-management', 'device', 'track-mode', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceTrackMode(deviceId.value)
  },
})

const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

const reportFrequency = computed<TrackFrequency | null>(() => modeState.value.data ?? null)

const deviceRealtime = useDeviceRealtimeLocation(deviceId)
const deviceFix = deviceRealtime.lastFix

const {
  address,
  pending: addressPending,
  load: loadAddress,
  clear: clearAddress,
} = usePointAddress()

const dayPoint = computed(() => {
  const point = deviceFix.value
  return point ? (buildDayTrack([point])[0] ?? null) : null
})

const sharedPoints = computed(() => parseSharedPoints(route.query))
const sharedView = computed(() => sharedPoints.value.length > 0)

const FALLBACK_PANEL_HEIGHT = 338
const focusInsets = shallowRef({ top: 0, bottom: FALLBACK_PANEL_HEIGHT })
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')

function panelHeight(): number {
  const element = panelRef.value?.$el
  if (!(element instanceof HTMLElement)) return FALLBACK_PANEL_HEIGHT
  const { height } = element.getBoundingClientRect()
  return height > 0 ? height : FALLBACK_PANEL_HEIGHT
}

const focus = shallowRef<AMapPoint | null>(null)

const fenceWarning = computed(() => {
  if (reportFrequency.value === 'off') return t('device.fenceDisabledTip')
  if (reportFrequency.value === 'low') return t('device.fenceLowFrequencyTip')
  return ''
})

const realtime = useRealtimeLocation({
  source: createPageLocationSource({ lng: 114.0668, lat: 22.6305 }),
  immediate: true,
})

const myMarker = computed(() => {
  const fix = realtime.point.value
  return fix ? { lng: fix.longitude, lat: fix.latitude } : null
})

const deviceMarker = computed(() => dayPoint.value)

const entryTarget = shallowRef<AMapPoint | null>(null)
watch(
  [deviceId, dayPoint],
  ([id, point], previous) => {
    if (id !== previous?.[0]) {
      entryTarget.value = point ? { lng: point.lng, lat: point.lat } : null
      return
    }
    if (point && !entryTarget.value) entryTarget.value = { lng: point.lng, lat: point.lat }
  },
  { immediate: true },
)

const center = computed(
  () =>
    sharedPoints.value[0] ??
    entryTarget.value ??
    myMarker.value ?? {
      lng: editor.fence.value?.lng ?? 114.0668,
      lat: editor.fence.value?.lat ?? 22.6305,
    },
)

const selection = shallowRef<PanelSelection | null>(null)
const defaultSelection = computed<PanelSelection | null>(() => {
  if (sosSubjects.value.length > 0) return { key: 'sos', index: 0 }
  if (deviceSubject.value) return { key: 'device' }
  if (meSubject.value) return { key: 'me' }
  return null
})
const active = computed(() => selection.value ?? defaultSelection.value)
const collapsed = shallowRef(!sharedView.value)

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

const deviceSubject = computed<MapSubject | null>(() => {
  const point = dayPoint.value
  if (!point) return null
  return {
    key: 'device',
    label: t('device.deviceLocation'),
    point,
    time: point.time ? formatTrackTime(point.time) : undefined,
    rawLng: point.rawLng,
    rawLat: point.rawLat,
    accuracy: point.radius,
    coordType: point.coordType,
  }
})

const sosSubjects = computed<MapSubject[]>(() =>
  sharedPoints.value.map((point, index, all) => ({
    key: 'sos',
    label: t('device.sosLocation'),
    point,
    time: point.time || undefined,
    addressName: point.addressName,
    rawLng: point.rawLng,
    rawLat: point.rawLat,
    accuracy: point.radius,
    coordType: point.coordType,
    step: { index, count: all.length },
  })),
)

function subjectAt(selected: PanelSelection | null): MapSubject | null {
  if (!selected) return null
  switch (selected.key) {
    case 'me':
      return meSubject.value
    case 'device':
      return deviceSubject.value
    case 'sos':
      return sosSubjects.value[selected.index ?? 0] ?? null
  }
}

const activeSubject = computed(() => subjectAt(active.value))

const tabs = computed(() => {
  const list: { key: PanelKey; label: string }[] = [{ key: 'me', label: t('device.myLocation') }]
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (sosSubjects.value.length > 0) list.push({ key: 'sos', label: t('device.sosLocation') })
  return list
})

const activeRows = computed(() => (activeSubject.value ? subjectRows(activeSubject.value, t) : []))

const selectedSharedIndex = computed(() =>
  active.value?.key === 'sos' ? (active.value.index ?? 0) : null,
)

function loadSubjectAddress(subject: MapSubject): void {
  if (subject.addressName) {
    clearAddress()
    return
  }
  void loadAddress(subject.point)
}

watch(deviceFix, (fix) => {
  if (!fix || collapsed.value || active.value?.key !== 'device') return
  const subject = deviceSubject.value
  if (subject) loadSubjectAddress(subject)
})

function openSubject(next: PanelSelection): void {
  const subject = subjectAt(next)
  if (!subject && next.key !== 'me') return
  fenceDrawerOpen.value = false
  selection.value = next
  if (subject) loadSubjectAddress(subject)
  else clearAddress()
  if (collapsed.value) {
    collapsed.value = false
    return
  }
  void nextTick(focusSubject)
}

function focusSubject(): void {
  const subject = activeSubject.value
  if (!subject) return
  focusInsets.value = { top: 0, bottom: panelHeight() }
  focus.value = { lng: subject.point.lng, lat: subject.point.lat }
}

watch(collapsed, (value, was) => {
  if (!was || value) return
  void nextTick(focusSubject)
  const subject = activeSubject.value
  if (subject) loadSubjectAddress(subject)
})

function selectTab(key: string): void {
  if (key !== 'me' && key !== 'device' && key !== 'sos') return
  if (active.value?.key === key) return
  openSubject({ key })
}

function stepSubject(delta: number): void {
  const selected = active.value
  if (selected?.key !== 'sos') return
  const next = (selected.index ?? 0) + delta
  openSubject({
    key: 'sos',
    index: Math.min(Math.max(next, 0), sosSubjects.value.length - 1),
  })
}

function openMePanel(): void {
  openSubject({ key: 'me' })
}

function openDevicePanel(): void {
  openSubject({ key: 'device' })
}

async function openDeviceFromRail(): Promise<void> {
  const fix = await deviceRealtime.refresh()
  if (!fix) {
    showToast(t('device.noDeviceLocation'), { type: 'info' })
    return
  }
  openDevicePanel()
}

function openSharedPanel(index: number): void {
  openSubject({ key: 'sos', index })
}

onMounted(() => {
  if (sharedView.value) openSharedPanel(0)
})

const selfStatus = useSelfLocationStatus(realtime, t)
const myTitle = selfStatus.titleText
const canRetryRealtime = selfStatus.canRetry

const activeIsMe = computed(() => active.value?.key === 'me')

const activeTitle = computed(() => {
  if (!activeIsMe.value) return activeSubject.value?.time
  return selfStatus.titleText.value
})

const activeAddress = computed(() => {
  const subject = activeIsMe.value ? meSubject.value : activeSubject.value
  return subject ? subject.addressName || address.value || formatTrackPoint(subject.point) : ''
})

const activeAddressPending = computed(() =>
  activeIsMe.value && !meSubject.value ? false : addressPending.value,
)

const navigating = shallowRef(false)

async function navigateToPoint(): Promise<void> {
  if (navigating.value) return
  const subject = activeSubject.value
  if (!subject) return
  navigating.value = true
  try {
    if (featureSupported('navigate-to') === true) {
      const result = await navigateTo({
        longitude: subject.point.lng,
        latitude: subject.point.lat,
        coordType: 'gcj02',
        name: subject.addressName || address.value || undefined,
        address: address.value || undefined,
      })
      if (result.ok) return
    }
    openExternalUrl(buildAmapNavigationUrl(subject.point, myMarker.value))
  } finally {
    navigating.value = false
  }
}

const fencePanel = shallowRef<FencePanelKey>('fence')
const fenceCollapsed = shallowRef(false)
const fenceDrawerOpen = shallowRef(false)

const fenceEditing = computed(
  () => fenceDrawerOpen.value && editor.editing.value && !sharedView.value,
)

const fenceDrawer = useTemplateRef<InstanceType<typeof FenceLocationDrawer>>('fenceDrawer')
const fenceInset = computed(() => fenceDrawer.value?.bottomInset ?? 0)

function openFenceDrawerView(): void {
  fenceDrawerOpen.value = true
  fenceCollapsed.value = false
  fencePanel.value = 'fence'
  editor.editing.value = false
  focus.value = null
}

let fenceEntryOpened = false
if (props.fenceEntry) {
  watch(
    () => editor.state.value.status,
    (status) => {
      if (status !== 'success' || fenceEntryOpened) return
      fenceEntryOpened = true
      if (sharedView.value) return
      openFenceDrawerView()
      editor.editing.value = editor.fence.value == null
    },
    { immediate: true },
  )
}

function selectFencePanel(key: string): void {
  if (key !== 'fence' && key !== 'old' && key !== 'me') return
  if (key === 'old' && !(editor.fence.value && editor.pending.value)) return
  fencePanel.value = key
}

function openFenceEdit(): void {
  if (sharedView.value) return
  editor.editFence()
}

watch(editor.fence, (stored) => {
  if (!stored) {
    if (fencePanel.value === 'old') fencePanel.value = 'fence'
    return
  }
  void editor.showAddress({ lng: stored.lng, lat: stored.lat })
})

watch(editor.pending, (value) => {
  if (!value && fencePanel.value === 'old') fencePanel.value = 'fence'
})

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

const addConfirmation = shallowRef(false)

const railVisible = computed(
  () => collapsed.value && (fenceCollapsed.value || !fenceDrawerOpen.value),
)

function openFence(): void {
  if (editor.fence.value) {
    if (!fenceDrawerOpen.value) openFenceDrawerView()
    return
  }
  addConfirmation.value = true
}

function confirmAddFence(): void {
  addConfirmation.value = false
  fenceDrawerOpen.value = true
  fenceCollapsed.value = false
  fencePanel.value = 'fence'
  editor.editing.value = true
  focus.value = null
}
</script>

<template>
  <div class="page">
    <PageHeader :title="fenceEntry ? t('device.fenceTitle') : t('device.locationAndFence')" />
    <main class="map-viewport">
      <QueryState
        :status="editor.state.value.status"
        :error="editor.state.value.error"
        :optional="sharedView"
        @retry="editor.reload()"
      >
        <MapCanvas
          :center="fenceEditing ? editor.mapCenter.value : center"
          :marker="deviceMarker"
          :marker-avatar="device?.avatar ?? null"
          :marker-name="device?.nick ?? ''"
          :me="myMarker"
          :fence="fenceEditing ? editor.preview.value : editor.fence.value"
          :fence-from="fenceEditing ? editor.fenceFrom.value : null"
          :fit-nonce="editor.fitNonce.value"
          :bottom-inset="fenceEditing ? fenceInset : 0"
          :editing="fenceEditing"
          :points="sharedPoints"
          :selected-point-index="selectedSharedIndex"
          :focus="focus"
          :focus-insets="focusInsets"
          @device-marker-click="openDevicePanel"
          @select-point="openSharedPanel"
          @me-marker-click="openMePanel"
          @my-location-click="openMePanel"
          @fence-click="openFenceDrawerView"
          @map-interaction="collapsed = true"
          @pick="editor.pickCenter"
        />

        <FenceLocationDrawer
          ref="fenceDrawer"
          data-fence-drawer=""
          v-model:collapsed="fenceCollapsed"
          :editor="editor"
          :active="fencePanel"
          :hidden="!fenceDrawerOpen"
          :can-edit="!sharedView"
          :me-tab="{
            title: myTitle,
            rows: meRows,
            canRetry: canRetryRealtime,
            retry: selfStatus.restart,
          }"
          @select="selectFencePanel"
          @edit="openFenceEdit"
          @navigate="navigateToFence"
        />

        <Transition name="sheet">
          <MapPointPanel
            v-if="active"
            ref="panel"
            v-model:collapsed="collapsed"
            :hidden="fenceDrawerOpen"
            :tabs="tabs"
            :active="active?.key ?? ''"
            :title="activeTitle"
            :address="activeAddress"
            :address-pending="activeAddressPending"
            :rows="activeRows"
            :step="activeSubject?.step ?? null"
            @select="selectTab"
            @previous="stepSubject(-1)"
            @next="stepSubject(1)"
          >
            <template v-if="!activeIsMe" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="navigateToPoint"
              >
                {{ t('device.navigateTo') }}
              </button>
            </template>
            <template v-else-if="canRetryRealtime" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="selfStatus.restart"
              >
                {{ t('error.retry') }}
              </button>
            </template>
          </MapPointPanel>
        </Transition>

        <div v-if="railVisible" class="absolute right-4 top-4 z-20 flex flex-col space-y-3">
          <template v-if="sharedView">
            <MapRailButton
              icon="i-ph-map-pin"
              :label="t('device.locationTool')"
              @click="openSharedPanel(0)"
            />
            <MapRailButton
              icon="i-ph-share-network"
              :label="t('device.shareTool')"
              :disabled="deviceFix == null"
              @click="openDevicePanel"
            />
          </template>
          <template v-else>
            <MapRailButton
              icon="i-ph-map-pin"
              :label="t('device.locationTool')"
              @click="openDeviceFromRail"
            />
            <MapRailButton
              icon="i-ph-crosshair"
              :label="t('device.fenceButton')"
              :aria-label="editor.fence.value ? t('device.fenceEdit') : t('device.fenceAdd')"
              @click="openFence"
            />
            <MapRailButton
              v-if="deviceId != null"
              icon="i-ph-sliders-horizontal"
              :label="t('device.trackSettingShort')"
              :aria-label="t('device.trackSetting')"
              :to="`/devices/${deviceId}/track-setting`"
            />
          </template>
        </div>

        <div class="bottom-36 left-4 right-4 z-2 absolute">
          <RouterLink
            v-if="fenceWarning && deviceId != null && !sharedView"
            :to="`/devices/${deviceId}/track-setting`"
            class="block w-full rounded-large bg-surface-elevated px-4 py-3 text-2nd-body shadow-lg"
          >
            {{ fenceWarning }}
          </RouterLink>
        </div>
      </QueryState>
    </main>

    <BaseModal
      v-if="addConfirmation"
      :title="t('device.fenceAdd')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="t('modal.confirm')"
      @cancel="addConfirmation = false"
      @confirm="confirmAddFence"
    >
      <p>{{ t('device.fenceAddConfirm') }}</p>
    </BaseModal>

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
