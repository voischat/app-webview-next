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
import {
  getDeviceDetail,
  getDeviceFence,
  getDeviceTrackMode,
  type DeviceFence,
  type TrackFrequency,
} from '~/utils/device-api'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/map-subjects'
import { buildAmapNavigationUrl, parseSharedPoints } from '~/utils/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime } from '~/utils/track'

/** The panel's active coordinate type. `index` picks one point of a multi type. */
type PanelKey = 'me' | 'device' | 'sos' | 'fence'
type PanelSelection = { key: PanelKey; index?: number }

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const router = useRouter()
const { showToast } = useToast()

const deviceId = computed(() => parseRouteParamId(route.params.id))

/** The device's fence; the plain view gates on it, the shared view stays optional. */
const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'location', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceFence(deviceId.value)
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

const fence = computed<DeviceFence | null>(() => state.value.data ?? null)
const reportFrequency = computed<TrackFrequency | null>(() => modeState.value.data ?? null)

/** The device's own fix, polled; its last good answer survives a null poll. */
const deviceRealtime = useDeviceRealtimeLocation(deviceId)
const deviceFix = deviceRealtime.lastFix

const {
  address,
  pending: addressPending,
  load: loadAddress,
  clear: clearAddress,
} = usePointAddress()

/** The latest fix in GCJ-02, shared by the marker and the panel. */
const dayPoint = computed(() => {
  const point = deviceFix.value
  return point ? (buildDayTrack([point])[0] ?? null) : null
})

/** The App's SOS points from the URL; an empty list is the plain page. */
const sharedPoints = computed(() => parseSharedPoints(route.query))
const sharedView = computed(() => sharedPoints.value.length > 0)

/**
 * What covers the map while a sheet is open: the status pill's band at the top
 * and the rendered sheet at the bottom, flush with the map's edge. A focused
 * point lands between them. The sheet grows with its tab, step and action rows,
 * so its height is measured after each change; jsdom has no layout, hence the
 * fallback.
 */
const FALLBACK_PANEL_HEIGHT = 338
const focusInsets = shallowRef({ top: 64, bottom: FALLBACK_PANEL_HEIGHT })
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')

/** The panel's rendered height, or the fallback when it has not painted yet. */
function panelHeight(): number {
  const element = panelRef.value?.$el
  if (!(element instanceof HTMLElement)) return FALLBACK_PANEL_HEIGHT
  const { height } = element.getBoundingClientRect()
  return height > 0 ? height : FALLBACK_PANEL_HEIGHT
}

/** A new point object pans the map, the way the track page's selection does. */
const focus = shallowRef<AMapPoint | null>(null)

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

/** The device's dot: its freshest realtime fix, converted for the GCJ-02 map. */
const deviceMarker = computed(() => dayPoint.value)

/**
 * The first fix after entry places the camera; later polls move only the dot,
 * so the user's pan and zoom survive. A device change drops the frozen target.
 */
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

/** The SOS point leads its view; a plain visit starts on the device, then the phone. */
const center = computed(
  () =>
    sharedPoints.value[0] ??
    entryTarget.value ??
    myMarker.value ?? {
      lng: fence.value?.lng ?? 114.0668,
      lat: fence.value?.lat ?? 22.6305,
    },
)

/** The user's pick; null until a marker, a tab or a tool chooses one. */
const selection = shallowRef<PanelSelection | null>(null)
/**
 * What the sheet shows before any pick, in the page's order of interest: the
 * alert's first point, the device, the fence, then the phone.
 */
const defaultSelection = computed<PanelSelection | null>(() => {
  if (sosSubjects.value.length > 0) return { key: 'sos', index: 0 }
  if (deviceSubject.value) return { key: 'device' }
  if (fenceSubject.value) return { key: 'fence' }
  if (meSubject.value) return { key: 'me' }
  return null
})
const active = computed(() => selection.value ?? defaultSelection.value)
/**
 * The sheet has no closed state: the SOS entry opens it on the main point,
 * while the plain page starts as the strip at the map's bottom.
 */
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
    // The SOS point keeps its full date: an alert may be older than today.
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
  const list: { key: PanelKey; label: string }[] = []
  if (meSubject.value) list.push({ key: 'me', label: meSubject.value.label })
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (sosSubjects.value.length > 0) list.push({ key: 'sos', label: t('device.sosLocation') })
  if (fenceSubject.value) list.push({ key: 'fence', label: fenceSubject.value.label })
  return list
})

const activeRows = computed(() => (activeSubject.value ? subjectRows(activeSubject.value, t) : []))

const selectedSharedIndex = computed(() =>
  active.value?.key === 'sos' ? (active.value.index ?? 0) : null,
)

/** Shows a subject's place name; a supplied one skips the lookup, so no skeleton runs. */
function loadSubjectAddress(subject: MapSubject): void {
  if (subject.addressName) {
    clearAddress()
    return
  }
  void loadAddress(subject.point)
}

// The device tab's address follows the polling fix; another tab keeps its
// point's address, and a folded sheet reloads on unfold.
watch(deviceFix, (fix) => {
  if (!fix || collapsed.value || active.value?.key !== 'device') return
  const subject = deviceSubject.value
  if (subject) loadSubjectAddress(subject)
})

function openSubject(next: PanelSelection): void {
  const subject = subjectAt(next)
  if (!subject) return
  selection.value = next
  loadSubjectAddress(subject)
  if (collapsed.value) {
    // Unfolding runs the watcher below, which measures and focuses the new subject.
    collapsed.value = false
    return
  }
  // The focus band depends on the panel this subject renders, so measure it first.
  void nextTick(focusSubject)
}

/** Puts the open subject mid-band; the sheet's height sets the band's bottom. */
function focusSubject(): void {
  const subject = activeSubject.value
  if (!subject) return
  focusInsets.value = { top: 64, bottom: panelHeight() }
  focus.value = { lng: subject.point.lng, lat: subject.point.lat }
}

// Unfolding from the strip brings the shown subject back into the band.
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

/** The rail's 位置 tool doubles as the retry: refresh once, then open the tab. */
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

// The App's SOS entry already named what to show, so the page opens the main
// point's panel and lets the existing focus path aim the camera at it.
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

/** The sheet's 导航到 TA; `from` rides along only once the phone has a fix. */
function navigateToPoint(): void {
  const point = activeSubject.value?.point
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
          :focus-insets="focusInsets"
          @device-marker-click="openDevicePanel"
          @select-point="openSharedPanel"
          @me-marker-click="openMePanel"
          @fence-click="openFencePanel"
          @map-interaction="collapsed = true"
        />

        <Transition name="sheet">
          <MapPointPanel
            v-if="activeSubject"
            ref="panel"
            v-model:collapsed="collapsed"
            :tabs="tabs"
            :active="active?.key ?? ''"
            :title="activeSubject.time"
            :address="activeSubject.addressName || address || formatTrackPoint(activeSubject.point)"
            :address-pending="addressPending"
            :rows="activeRows"
            :step="activeSubject.step ?? null"
            @select="selectTab"
            @previous="stepSubject(-1)"
            @next="stepSubject(1)"
          >
            <template v-if="activeSubject.key !== 'me'" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="navigateToPoint"
              >
                {{ t('device.navigateTo') }}
              </button>
            </template>
          </MapPointPanel>
        </Transition>

        <!-- Native chrome: a vertical stack of white rounded squares on the
             right, icon over label. The SOS view swaps the fence tools for the
             alert's two entries; a plain visit keeps location, fence and
             settings. An open sheet owns the map bottom, so the rail steps
             aside. -->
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
