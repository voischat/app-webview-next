<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapRailButton from '~/components/device/MapRailButton.vue'
import TrackPointPopup from '~/components/device/TrackPointPopup.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import type { AMapPoint } from '~/composables/useAMap'
import { usePointAddress } from '~/composables/usePointAddress'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import {
  getDeviceDetail,
  getDeviceFence,
  getDeviceTrackMode,
  getRecentTrackPoint,
  type DeviceFence,
  type TrackFrequency,
  type TrackPoint,
} from '~/utils/device-api'
import { openExternalUrl } from '~/utils/external-navigation'
import { buildAmapNavigationUrl, parseSharedPoints } from '~/utils/shared-points'
import { buildDayTrack, type TrackMapPoint } from '~/utils/track'

/** The bottom panel's subject: the device's day point or one shared point. */
type PopupTarget = { kind: 'device' } | { kind: 'shared'; index: number }

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()

const deviceId = computed(() => parseRouteParamId(route.params.id))

/** Fence + the day's last track point, both real endpoints. */
const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'location', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return Promise.all([getDeviceFence(deviceId.value), getRecentTrackPoint(deviceId.value)])
  },
})

/**
 * Same key as the 轨迹上报设置 page, so its save invalidates this entry and the
 * fence warning follows the new frequency. Keeping mode out of the page query
 * also means a mode failure hides only the warning, never the map.
 */
const { state: modeState } = useQuery({
  key: () => ['device-management', 'device', 'track-mode', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceTrackMode(deviceId.value)
  },
})

/** Same key as the device-detail page, so navigating back and forth shares the cache. */
const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

const fence = computed<DeviceFence | null>(() => state.value.data?.[0] ?? null)
const reportFrequency = computed<TrackFrequency | null>(() => modeState.value.data ?? null)
const recentPoint = computed<TrackPoint | null>(() => state.value.data?.[1] ?? null)

const {
  address,
  pending: addressPending,
  load: loadAddress,
  clear: clearAddress,
} = usePointAddress()

/** The latest point converted for the panel; the map keeps its own marker. */
const dayPoint = computed(() => {
  const point = recentPoint.value
  return point ? (buildDayTrack([point])[0] ?? null) : null
})

/** The App's SOS points from the URL; an empty list is the plain page. */
const sharedPoints = computed(() => parseSharedPoints(route.query))
const sharedView = computed(() => sharedPoints.value.length > 0)

const popup = shallowRef<PopupTarget | null>(null)

const popupPoint = computed<TrackMapPoint | null>(() => {
  const target = popup.value
  if (!target) return null
  if (target.kind === 'device') return dayPoint.value
  return sharedPoints.value[target.index] ?? null
})

const selectedSharedIndex = computed(() =>
  popup.value?.kind === 'shared' ? popup.value.index : null,
)

/**
 * How far above the map's centre a focused point lands. This page's visible
 * band runs from the status pill (about 64px of the map's top) to the point
 * panel (about 280px plus its 16px gap), so half the difference lands mid-band.
 */
const FOCUS_LIFT = 116

/** A new point object pans the map, the way the track page's selection does. */
const focus = shallowRef<AMapPoint | null>(null)

function openPanel(target: PopupTarget): void {
  const point = target.kind === 'device' ? dayPoint.value : sharedPoints.value[target.index]
  if (!point) return
  popup.value = target
  void loadAddress(point)
  // The fitted view can leave the subject off-screen. The plain page keeps its still camera.
  if (sharedView.value) focus.value = { lng: point.lng, lat: point.lat }
}

function openDevicePanel(): void {
  openPanel({ kind: 'device' })
}

function openSharedPanel(index: number): void {
  openPanel({ kind: 'shared', index })
}

function closePanel(): void {
  popup.value = null
  clearAddress()
}

/** Native warns on both `off` and `low`: the fence cannot fire either way. */
const fenceWarning = computed(() => {
  if (reportFrequency.value === 'off') return t('device.fenceDisabledTip')
  if (reportFrequency.value === 'low') return t('device.fenceLowFrequencyTip')
  return ''
})

/**
 * The phone's own live position: the bridge loop (`start-location`) in the
 * app, the walking debug dot on the DevServer, and the browser's geolocation
 * in plain H5. The device's position never comes from here.
 */
const realtime = useRealtimeLocation({
  source: createPageLocationSource({ lng: 114.0668, lat: 22.6305 }),
  immediate: true,
})

const myMarker = computed(() => {
  const fix = realtime.point.value
  return fix ? { lng: fix.longitude, lat: fix.latitude } : null
})

/** The device's dot: the day's last track point until a fresher source exists. */
const deviceMarker = computed(() =>
  recentPoint.value ? { lng: recentPoint.value.lng, lat: recentPoint.value.lat } : null,
)

/** The SOS point leads its view; a plain visit starts on the device, then the phone. */
const center = computed(
  () =>
    sharedPoints.value[0] ??
    deviceMarker.value ??
    myMarker.value ?? {
      lng: fence.value?.lng ?? 114.0668,
      lat: fence.value?.lat ?? 22.6305,
    },
)

const myTime = computed(() => {
  const fix = realtime.point.value
  if (!fix) return ''
  const date = new Date(fix.time)
  const hh = `${date.getHours()}`.padStart(2, '0')
  const mm = `${date.getMinutes()}`.padStart(2, '0')
  const ss = `${date.getSeconds()}`.padStart(2, '0')
  return `${hh}:${mm}:${ss}`
})

/** One tap to restart the loop after it gave up or hit a permission wall. */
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
      // While native's dialog holds the start answer, the permission probe
      // labels the wait; it never changes what gets called.
      return realtime.permission.value === 'denied'
        ? t('device.realtimePendingPermission')
        : t('device.myLocationWaiting')
    case 'denied':
      return t('device.realtimeDenied')
    case 'error':
      return t('device.myLocationError')
    case 'unsupported':
      return ''
    default:
      return t('device.myLocationIdle')
  }
})

/** The SOS panel's 用户位置: centre on the phone's fix, or retry the loop for one. */
function showMyLocation(): void {
  const fix = realtime.point.value
  if (fix) {
    focus.value = { lng: fix.longitude, lat: fix.latitude }
    return
  }
  if (canRetryRealtime.value) realtime.start()
}

/** The SOS panel's 导航到 TA; `from` rides along only once the phone has a fix. */
function navigateToPoint(): void {
  const point = popupPoint.value
  if (!point) return
  openExternalUrl(buildAmapNavigationUrl(point, myMarker.value))
}

/** Native's 围栏 shortcut: explain the gesture first, then open the editor. */
const addConfirmation = shallowRef(false)

function openFenceEditor(): void {
  if (deviceId.value == null) return
  void router.push(`/devices/${deviceId.value}/fence`)
}

function openFence(): void {
  // An existing fence goes straight to the editor, where it is editable and
  // deletable; only a missing fence asks for confirmation first.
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
          :focus-lift="FOCUS_LIFT"
          @device-marker-click="openDevicePanel"
          @select-point="openSharedPanel"
        />

        <TrackPointPopup
          v-if="popupPoint"
          :point="popupPoint"
          :index="0"
          :count="1"
          :address="address"
          :address-pending="addressPending"
          @close="closePanel"
        >
          <template v-if="sharedView" #actions>
            <button
              type="button"
              class="modal-action bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
              @click="showMyLocation"
            >
              {{ t('device.userLocation') }}
            </button>
            <button
              type="button"
              class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
              @click="navigateToPoint"
            >
              {{ t('device.navigateTo') }}
            </button>
          </template>
        </TrackPointPopup>

        <!-- Native chrome: a vertical stack of white rounded squares on the
             right, icon over label. The SOS view swaps the fence tools for the
             alert's two entries; a plain visit keeps fence and settings. -->
        <div class="absolute right-4 top-4 z-20 flex flex-col space-y-3">
          <template v-if="sharedView">
            <MapRailButton
              icon="i-ph-map-pin"
              :label="t('device.locationTool')"
              @click="openSharedPanel(0)"
            />
            <MapRailButton
              icon="i-ph-share-network"
              :label="t('device.shareTool')"
              :disabled="dayPoint == null"
              @click="openDevicePanel"
            />
          </template>
          <template v-else>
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

        <!-- The live location runs in the background, so it reports as one
             compact line, top-centred on the canvas like native. The capped
             width keeps long guidance clear of the fence button at top-right. -->
        <div class="left-4 right-4 top-4 z-2 pointer-events-none absolute flex justify-center">
          <button
            v-if="myStatus"
            type="button"
            class="max-w-[calc(100%-8rem)] min-h-9 flex items-center rounded-full bg-surface-elevated px-3 text-small text-text-secondary shadow-lg"
            :class="canRetryRealtime ? 'pointer-events-auto' : 'pointer-events-none'"
            :aria-label="myStatus"
            @click="retryRealtime"
          >
            <span
              v-if="realtime.status.value === 'tracking'"
              class="mr-2 inline-block h-2 w-2 flex-none rounded-full bg-primary"
              aria-hidden="true"
            />
            <span>{{ myStatus }}</span>
            <span v-if="myTime" class="ml-2">{{ myTime }}</span>
          </button>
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
