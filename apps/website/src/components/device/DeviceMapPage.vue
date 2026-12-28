<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { useResizeObserver, useWindowSize } from '@vueuse/core'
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
import { useRoute } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import FormFieldError from '~/components/FormFieldError.vue'
import FenceTabContent from '~/components/device/FenceTabContent.vue'
import FrequencySettingPanel from '~/components/device/FrequencySettingPanel.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import MapRailButton from '~/components/device/MapRailButton.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import type { AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { useFenceEditor } from '~/composables/useFenceEditor'
import { usePointAddress } from '~/composables/usePointAddress'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { useToast } from '~/composables/useToast'
import { featureSupported, probeFeatureSupport } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import { getDeviceDetail, getDeviceFenceAlertMode, type Frequency } from '~/api/device'
import { openExternalUrl } from '~/utils/external-navigation'
import { FENCE_ALERT_SETTING } from '~/utils/frequency-setting'
import { circleFocus, pointFocus, type MapFocus } from '~/utils/geo/map-focus'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl, parseSharedPoints } from '~/utils/geo/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime } from '~/utils/geo/track'
import { uiScale } from '~/utils/ui-unit'

type PanelKey = 'me' | 'device' | 'fence' | 'old' | 'sos'
type PanelSelection = { key: PanelKey; index?: number }

const props = defineProps<{ fenceEntry?: boolean }>()

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()

void probeFeatureSupport()

const deviceId = computed(() => parseRouteParamId(route.params.id))

const editor = useFenceEditor(deviceId, t)

const { state: alertModeState } = useQuery({
  key: () => ['device-management', 'device', 'fence-mode', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceFenceAlertMode(deviceId.value)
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

const fenceAlertMode = computed<Frequency | null>(() => alertModeState.value.data ?? null)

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
const DRAWER_PEEK = 44
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')
const { width: viewportWidth } = useWindowSize()
const drawerPeek = computed(() => DRAWER_PEEK * uiScale(viewportWidth.value))
const fallbackPanelHeight = computed(() => FALLBACK_PANEL_HEIGHT * uiScale(viewportWidth.value))

function panelHeight(): number {
  const element = panelRef.value?.$el
  if (!(element instanceof HTMLElement)) return fallbackPanelHeight.value
  const { height } = element.getBoundingClientRect()
  return height > 0 ? height : fallbackPanelHeight.value
}

const focus = shallowRef<MapFocus | null>(null)

const fenceWarning = computed(() => {
  if (fenceAlertMode.value === 'off') return t('device.fenceAlertOffTip')
  if (fenceAlertMode.value === 'high') return t('device.fenceAlertHighTip')
  return ''
})

const alertSettingOpen = shallowRef(false)

function openAlertSetting(): void {
  alertSettingOpen.value = true
}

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
const activeKey = computed(() => active.value?.key ?? '')
const collapsed = shallowRef(!sharedView.value)

const panelEl = computed(() =>
  panelRef.value?.$el instanceof HTMLElement ? panelRef.value.$el : null,
)
const drawerHeight = shallowRef(0)
useResizeObserver(panelEl, () => {
  drawerHeight.value = panelEl.value ? Math.ceil(panelEl.value.getBoundingClientRect().height) : 0
})
const bottomInset = computed(() =>
  collapsed.value ? drawerPeek.value : drawerHeight.value || fallbackPanelHeight.value,
)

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
    default:
      return null
  }
}

const activeSubject = computed(() => subjectAt(active.value))

const tabs = computed(() => {
  const list: { key: PanelKey; label: string }[] = [{ key: 'me', label: t('device.myLocation') }]
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (editor.fence.value != null || (!sharedView.value && editor.editing.value)) {
    list.push({ key: 'fence', label: t('device.fenceLocation') })
  }
  if (editor.fence.value && editor.pending.value) {
    list.push({ key: 'old', label: t('device.fenceOldLocation') })
  }
  if (sosSubjects.value.length > 0) list.push({ key: 'sos', label: t('device.sosLocation') })
  return list
})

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

function activeFocus(): MapFocus | null {
  const key = active.value?.key
  if (key === 'fence') {
    const circle = editor.editing.value ? editor.preview.value : editor.fence.value
    return circle ? circleFocus(circle) : null
  }
  if (key === 'old') {
    const stored = editor.fence.value
    return stored ? circleFocus(stored) : null
  }
  const subject = activeSubject.value
  return subject ? pointFocus(subject.point) : null
}

let focusScheduled = false

function scheduleFocus(): void {
  if (focusScheduled) return
  focusScheduled = true
  void nextTick(() => {
    focusScheduled = false
    if (collapsed.value) return
    const target = activeFocus()
    if (!target) return
    drawerHeight.value = panelHeight()
    focus.value = target
  })
}

function openSubject(next: PanelSelection): void {
  const subject = subjectAt(next)
  if (!subject && next.key !== 'me') return
  selection.value = next
  if (subject) loadSubjectAddress(subject)
  else clearAddress()
  if (collapsed.value) {
    collapsed.value = false
    return
  }
  scheduleFocus()
}

watch(collapsed, (value, was) => {
  if (!was || value) return
  scheduleFocus()
  const subject = activeSubject.value
  if (subject) loadSubjectAddress(subject)
})

function selectTab(key: string): void {
  if (key === 'fence' || key === 'old') {
    if (key === 'old' && !(editor.fence.value && editor.pending.value)) return
    if (active.value?.key === key) return
    selection.value = { key }
    scheduleFocus()
    return
  }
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
const canRetryRealtime = selfStatus.canRetry

const activeIsMe = computed(() => activeKey.value === 'me')
const activeIsFence = computed(() => activeKey.value === 'fence')
const activeIsOld = computed(() => activeKey.value === 'old')

const activeCircleKey = computed(() => {
  if (collapsed.value) return ''
  const key = active.value?.key
  if (key === 'old') {
    const stored = editor.fence.value
    return stored ? `old:${stored.lng},${stored.lat},${stored.radius}` : ''
  }
  if (key !== 'fence') return ''
  if (editor.editing.value) {
    const preview = editor.preview.value
    return preview ? `preview:${preview.lng},${preview.lat},${preview.radius}` : ''
  }
  const stored = editor.fence.value
  return stored ? `stored:${stored.lng},${stored.lat},${stored.radius}` : ''
})

watch(activeCircleKey, (key, previous) => {
  if (key && key !== previous) scheduleFocus()
})

const activeShowsNavigate = computed(
  () =>
    (active.value?.key === 'device' || active.value?.key === 'sos') && activeSubject.value != null,
)

const activeTitle = computed(() => {
  if (activeIsMe.value) return selfStatus.titleText.value
  if (activeIsFence.value || activeIsOld.value) return ''
  return activeSubject.value?.time
})

const activeAddress = computed(() => {
  if (activeIsFence.value) {
    return editor.editing.value
      ? editor.centerText.value || t('device.fencePickHint')
      : editor.oldAddress.value
  }
  if (activeIsOld.value) return editor.oldAddress.value
  const subject = activeIsMe.value ? meSubject.value : activeSubject.value
  return subject ? subject.addressName || address.value || formatTrackPoint(subject.point) : ''
})

const activeAddressPending = computed(() => {
  if (activeIsFence.value || activeIsOld.value) return false
  return activeIsMe.value && !meSubject.value ? false : addressPending.value
})

const activeRows = computed(() => {
  if (activeIsFence.value) {
    return editor.editing.value ? editor.fenceRows.value : editor.oldRows.value
  }
  if (activeIsOld.value) return editor.oldRows.value
  return activeSubject.value ? subjectRows(activeSubject.value, t) : []
})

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

const fenceEditing = computed(() => editor.editing.value && !sharedView.value)

function reveal(next: PanelSelection): void {
  const wasCollapsed = collapsed.value
  selection.value = next
  collapsed.value = false
  if (!wasCollapsed) scheduleFocus()
}

function openFenceView(): void {
  editor.editing.value = false
  reveal({ key: 'fence' })
}

function openOldFence(): void {
  if (!(editor.fence.value && editor.pending.value)) return
  reveal({ key: 'old' })
}

function onFencePick(point: AMapPoint): void {
  selection.value = { key: 'fence' }
  editor.pickCenter(point)
  scheduleFocus()
}

function onMapInteraction(): void {
  if (fenceEditing.value) return
  collapsed.value = true
}

let fenceEntryOpened = false
if (props.fenceEntry) {
  watch(
    () => editor.state.value.status,
    (status) => {
      if (status !== 'success' || fenceEntryOpened) return
      fenceEntryOpened = true
      if (sharedView.value) return
      selection.value = { key: 'fence' }
      const wasCollapsed = collapsed.value
      collapsed.value = false
      editor.editing.value = editor.fence.value == null
      if (!wasCollapsed) scheduleFocus()
    },
    { immediate: true },
  )
}

function openFenceEdit(): void {
  if (sharedView.value) return
  editor.editFence()
}

watch(editor.fence, (stored) => {
  if (!stored) {
    const key = selection.value?.key
    if (key === 'fence' || key === 'old') {
      selection.value = null
      const subject = subjectAt(defaultSelection.value)
      if (subject) loadSubjectAddress(subject)
      scheduleFocus()
    }
    return
  }
  void editor.showAddress({ lng: stored.lng, lat: stored.lat })
})

watch(editor.pending, (value) => {
  if (!value && selection.value?.key === 'old') {
    selection.value = { key: 'fence' }
  }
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

const railVisible = computed(() => collapsed.value)

function openFence(): void {
  if (editor.fence.value) {
    openFenceView()
    return
  }
  addConfirmation.value = true
}

function confirmAddFence(): void {
  addConfirmation.value = false
  selection.value = { key: 'fence' }
  collapsed.value = false
  editor.editing.value = true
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
          :bottom-inset="bottomInset"
          :editing="fenceEditing"
          :points="sharedPoints"
          :selected-point-index="selectedSharedIndex"
          :focus="focus"
          @device-marker-click="openDevicePanel"
          @select-point="openSharedPanel"
          @me-marker-click="openMePanel"
          @my-location-click="openMePanel"
          @fence-click="openFenceView"
          @old-fence-click="openOldFence"
          @map-interaction="onMapInteraction"
          @pick="onFencePick"
        />

        <Transition name="sheet">
          <MapPointPanel
            v-if="active"
            ref="panel"
            v-model:collapsed="collapsed"
            :tabs="tabs"
            :active="activeKey"
            :title="activeTitle"
            :address="activeAddress"
            :address-pending="activeAddressPending"
            :rows="activeRows"
            :step="activeSubject?.step ?? null"
            @select="selectTab"
            @previous="stepSubject(-1)"
            @next="stepSubject(1)"
          >
            <FenceTabContent
              v-if="activeIsFence"
              :editor="editor"
              :can-edit="!sharedView"
              :alert-mode="fenceAlertMode"
              @edit="openFenceEdit"
              @navigate="navigateToFence"
              @alert-setting="openAlertSetting"
            />
            <template v-if="activeShowsNavigate" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="navigateToPoint"
              >
                {{ t('device.navigateTo') }}
              </button>
            </template>
            <template v-else-if="activeIsMe" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                :class="{ invisible: !canRetryRealtime }"
                :disabled="!canRetryRealtime"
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

        <div class="bottom-[10.625rem] left-4 right-4 z-2 absolute">
          <button
            v-if="fenceWarning && deviceId != null && !sharedView"
            type="button"
            class="block w-full rounded-large bg-surface-elevated px-4 py-3 text-left text-2nd-body shadow-lg"
            @click="openAlertSetting"
          >
            {{ fenceWarning }}
          </button>
        </div>
      </QueryState>
    </main>

    <BaseModal
      v-if="alertSettingOpen"
      :title="t('device.fenceAlertSetting')"
      @cancel="alertSettingOpen = false"
    >
      <FrequencySettingPanel :device-id="deviceId" :config="FENCE_ALERT_SETTING" />
      <template #footer>
        <div class="flex">
          <button
            type="button"
            class="modal-action bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="alertSettingOpen = false"
          >
            {{ t('modal.cancel') }}
          </button>
        </div>
      </template>
    </BaseModal>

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
