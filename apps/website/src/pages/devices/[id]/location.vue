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
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import MapRailButton from '~/components/device/MapRailButton.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import type { AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { usePointAddress } from '~/composables/usePointAddress'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useToast } from '~/composables/useToast'
import { featureSupported, probeFeatureSupport } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import {
  getDeviceDetail,
  getDeviceFence,
  getDeviceTrackMode,
  type DeviceFence,
  type TrackFrequency,
} from '~/api/device'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl, parseSharedPoints } from '~/utils/geo/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime } from '~/utils/geo/track'

type PanelKey = 'me' | 'device' | 'sos' | 'fence'
type PanelSelection = { key: PanelKey; index?: number }

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const { showToast } = useToast()

void probeFeatureSupport()

const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'location', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceFence(deviceId.value)
  },
})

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

const fence = computed<DeviceFence | null>(() => state.value.data ?? null)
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
const focusInsets = shallowRef({ top: 64, bottom: FALLBACK_PANEL_HEIGHT })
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
      lng: fence.value?.lng ?? 114.0668,
      lat: fence.value?.lat ?? 22.6305,
    },
)

const selection = shallowRef<PanelSelection | null>(null)
const defaultSelection = computed<PanelSelection | null>(() => {
  if (sosSubjects.value.length > 0) return { key: 'sos', index: 0 }
  if (deviceSubject.value) return { key: 'device' }
  if (fenceSubject.value) return { key: 'fence' }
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

const fenceSubject = computed<MapSubject | null>(() => {
  const current = fence.value
  if (!current) return null
  return {
    key: 'fence',
    label: t('device.fenceLocation'),
    point: { lng: current.lng, lat: current.lat },
    radius: current.radius,
    coordType: 0,
  }
})

function subjectAt(selected: PanelSelection | null): MapSubject | null {
  if (!selected) return null
  switch (selected.key) {
    case 'me':
      return meSubject.value
    case 'device':
      return deviceSubject.value
    case 'sos':
      return sosSubjects.value[selected.index ?? 0] ?? null
    case 'fence':
      return fenceSubject.value
  }
}

const activeSubject = computed(() => subjectAt(active.value))

const tabs = computed(() => {
  const list: { key: PanelKey; label: string }[] = [{ key: 'me', label: t('device.myLocation') }]
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (sosSubjects.value.length > 0) list.push({ key: 'sos', label: t('device.sosLocation') })
  if (fenceSubject.value) list.push({ key: 'fence', label: fenceSubject.value.label })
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
  focusInsets.value = { top: 64, bottom: panelHeight() }
  focus.value = { lng: subject.point.lng, lat: subject.point.lat }
}

watch(collapsed, (value, was) => {
  if (!was || value) return
  void nextTick(focusSubject)
  const subject = activeSubject.value
  if (subject) loadSubjectAddress(subject)
})

function selectTab(key: string): void {
  if (key !== 'me' && key !== 'device' && key !== 'sos' && key !== 'fence') return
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

function openFencePanel(): void {
  openSubject({ key: 'fence' })
}

const myTime = computed(() => {
  const fix = realtime.point.value
  if (!fix) return ''
  const date = new Date(fix.time)
  const hh = `${date.getHours()}`.padStart(2, '0')
  const mm = `${date.getMinutes()}`.padStart(2, '0')
  const ss = `${date.getSeconds()}`.padStart(2, '0')
  return `${hh}:${mm}:${ss}`
})

const canRetryRealtime = computed(
  () => realtime.status.value === 'error' || realtime.status.value === 'denied',
)

function retryRealtime(): void {
  if (canRetryRealtime.value) realtime.start()
}

const myStatus = computed(() => {
  switch (realtime.status.value) {
    case 'tracking':
      return t('device.myLocationTracking')
    case 'starting':
      return realtime.permission.value === 'denied'
        ? t('device.realtimePendingPermission')
        : t('device.myLocationWaiting')
    case 'denied':
      return t('device.realtimeDenied')
    case 'error':
      return t('device.myLocationError')
    default:
      return t('device.myLocationIdle')
  }
})

const activeIsMe = computed(() => active.value?.key === 'me')

const activeTitle = computed(() => {
  if (!activeIsMe.value) return activeSubject.value?.time
  if (realtime.status.value === 'tracking' && myTime.value) {
    return `${myStatus.value} ${myTime.value}`
  }
  return myStatus.value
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

const addConfirmation = shallowRef(false)

function openFenceEditor(): void {
  if (deviceId.value == null) return
  void router.push(`/devices/${deviceId.value}/fence`)
}

function openFence(): void {
  if (fence.value) openFenceEditor()
  else addConfirmation.value = true
}

function startFence(): void {
  addConfirmation.value = false
  openFenceEditor()
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.locationAndFence')" />
    <main class="map-viewport">
      <QueryState
        :status="state.status"
        :error="state.error"
        :optional="sharedView"
        @retry="reload()"
      >
        <MapCanvas
          :center="center"
          :marker="deviceMarker"
          :marker-avatar="device?.avatar ?? null"
          :marker-name="device?.nick ?? ''"
          :me="myMarker"
          :fence="fence"
          :points="sharedPoints"
          :selected-point-index="selectedSharedIndex"
          :focus="focus"
          :focus-insets="focusInsets"
          @device-marker-click="openDevicePanel"
          @select-point="openSharedPanel"
          @me-marker-click="openMePanel"
          @my-location-click="openMePanel"
          @fence-click="openFencePanel"
          @map-interaction="collapsed = true"
        />

        <Transition name="sheet">
          <MapPointPanel
            v-if="active"
            ref="panel"
            v-model:collapsed="collapsed"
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
                @click="retryRealtime"
              >
                {{ t('error.retry') }}
              </button>
            </template>
          </MapPointPanel>
        </Transition>

        <div v-if="collapsed" class="absolute right-4 top-4 z-20 flex flex-col space-y-3">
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
              :aria-label="fence ? t('device.fenceEdit') : t('device.fenceAdd')"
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
      @confirm="startFence"
    >
      <p>{{ t('device.fenceAddConfirm') }}</p>
    </BaseModal>
  </div>
</template>
