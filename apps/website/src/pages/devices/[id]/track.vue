<script setup lang="ts">
import { parseDate } from '@internationalized/date'
import { useQuery } from '@pinia/colada'
import {
  computed,
  nextTick,
  onUnmounted,
  shallowRef,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AmapNavigationFrame from '~/components/device/AmapNavigationFrame.vue'
import FrequencySettingModal from '~/components/device/FrequencySettingModal.vue'
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import MapRailButton from '~/components/device/MapRailButton.vue'
import TrackCalendarModal from '~/components/device/TrackCalendarModal.vue'
import TrackPointDrawer from '~/components/device/TrackPointDrawer.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import type { AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { usePointAddress } from '~/composables/usePointAddress'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { useToast } from '~/composables/useToast'
import { featureSupported, probeFeatureSupport } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import { getDeviceDetail, getDeviceTrack } from '~/api/device'
import { FENCE_ALERT_SETTING } from '~/utils/frequency-setting'
import { pointFocus, type MapFocus } from '~/utils/geo/map-focus'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl } from '~/utils/geo/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime, toMapPoint } from '~/utils/geo/track'
import { uiScale } from '~/utils/ui-unit'

const DEFAULT_CENTER: AMapPoint = { lng: 114.0668, lat: 22.6305 }

const route = useRoute()
const { t } = useI18n({ useScope: 'global' })
const { showToast } = useToast()

void probeFeatureSupport()

const calendarOpen = shallowRef(true)
const calendarCollapsed = shallowRef(false)
const settingOpen = shallowRef(false)
const selectedDate = shallowRef<string | null>(null)
const awaitingDate = shallowRef<string | null>(null)
const pillCue = shallowRef(false)
const pillCueAlt = shallowRef(false)

const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

const deviceRealtime = useDeviceRealtimeLocation(deviceId)
const deviceFix = deviceRealtime.lastFix

const { state: trackState, refetch: reloadTrack } = useQuery({
  key: () => ['device-management', 'device', 'track', deviceId.value, selectedDate.value],
  enabled: () => selectedDate.value != null,
  query: () => {
    if (deviceId.value == null || selectedDate.value == null)
      throw new Error(t('device.invalidDevice'))
    return getDeviceTrack(deviceId.value, selectedDate.value)
  },
  placeholderData: (previousData) => previousData,
})

const recent = computed(() => {
  const point = deviceFix.value
  return point ? toMapPoint(point) : null
})
const trackPoints = computed(() => buildDayTrack(trackState.value.data ?? []))
const selection = shallowRef<{ key: 'me' | 'device' | 'track'; index?: number } | null>(null)
const defaultSelection = computed(() => {
  if (trackPoints.value.length > 0)
    return { key: 'track' as const, index: trackPoints.value.length - 1 }
  if (deviceFix.value) return { key: 'device' as const }
  if (realtime.point.value) return { key: 'me' as const }
  return null
})
const active = computed(() => selection.value ?? defaultSelection.value)
const panelCollapsed = shallowRef(true)
const listCollapsed = shallowRef(false)
const focus = shallowRef<MapFocus | null>(null)
const FALLBACK_PANEL_HEIGHT = 404
const bottomInset = shallowRef(FALLBACK_PANEL_HEIGHT * uiScale())
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')

function panelHeight(): number {
  const element = panelRef.value?.$el
  if (!(element instanceof HTMLElement)) return FALLBACK_PANEL_HEIGHT * uiScale()
  const { height } = element.getBoundingClientRect()
  return height > 0 ? height : FALLBACK_PANEL_HEIGHT * uiScale()
}
const listOpen = shallowRef(false)
const {
  address: pointAddress,
  pending: pointAddressPending,
  load: loadPointAddress,
  clear: clearPointAddress,
  clearCache: clearPointAddressCache,
} = usePointAddress()

const dateMissing = computed(() => selectedDate.value == null)

const dateLabel = computed(() => {
  if (selectedDate.value == null) return t('device.selectDatePlaceholder')
  const date = parseDate(selectedDate.value)
  return t('device.trackDate', { y: date.year, m: date.month, d: date.day })
})

const entryTarget = shallowRef<AMapPoint | null>(null)
watch(
  [deviceId, recent],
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
  () => trackPoints.value[trackPoints.value.length - 1] ?? entryTarget.value ?? DEFAULT_CENTER,
)

const realtime = useRealtimeLocation({
  source: createPageLocationSource(DEFAULT_CENTER),
  immediate: true,
})

const myMarker = computed(() => {
  const fix = realtime.point.value
  return fix ? { lng: fix.longitude, lat: fix.latitude } : null
})

const deviceSubject = computed<MapSubject | null>(() => {
  const point = deviceFix.value
  if (!point) return null
  return {
    key: 'device',
    label: t('device.deviceLocation'),
    point: toMapPoint(point),
    time: point.time ? formatTrackTime(point.time) : undefined,
    rawLng: point.lng,
    rawLat: point.lat,
    accuracy: point.radius,
    coordType: point.coordType,
  }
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

const trackSubjects = computed<MapSubject[]>(() =>
  trackPoints.value.map((point, index, all) => ({
    key: 'track',
    label: t('device.trackLocation'),
    point,
    time: point.time ? formatTrackTime(point.time) : undefined,
    rawLng: point.rawLng,
    rawLat: point.rawLat,
    accuracy: point.radius,
    coordType: point.coordType,
    step: { index, count: all.length },
  })),
)

function subjectAt(
  selected: {
    key: 'me' | 'device' | 'track'
    index?: number
  } | null,
): MapSubject | null {
  if (!selected) return null
  if (selected.key === 'me') return meSubject.value
  if (selected.key === 'device') return deviceSubject.value
  return trackSubjects.value[selected.index ?? trackSubjects.value.length - 1] ?? null
}

const activeSubject = computed(() => subjectAt(active.value))

const tabs = computed(() => {
  const list: { key: 'me' | 'device' | 'track'; label: string }[] = [
    { key: 'me', label: t('device.myLocation') },
  ]
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (trackSubjects.value.length > 0) list.push({ key: 'track', label: t('device.trackLocation') })
  return list
})

const activeRows = computed(() => (activeSubject.value ? subjectRows(activeSubject.value, t) : []))

const selectedTrackIndex = computed(() => {
  if (active.value?.key !== 'track' || trackPoints.value.length === 0) return null
  return active.value.index ?? trackPoints.value.length - 1
})

const sheetExpanded = computed(
  () => (active.value != null && !panelCollapsed.value) || (listOpen.value && !listCollapsed.value),
)

function focusSubject(): void {
  const subject = activeSubject.value
  if (!subject) return
  bottomInset.value = panelHeight()
  focus.value = pointFocus(subject.point)
}

watch(panelCollapsed, (value, was) => {
  if (!was || value) return
  void nextTick(focusSubject)
  const subject = activeSubject.value
  if (subject) void loadPointAddress(subject.point)
})

function openSubject(next: { key: 'me' | 'device' | 'track'; index?: number }): void {
  const subject = subjectAt(next)
  if (!subject && next.key !== 'me') return
  selection.value = next
  listOpen.value = false
  if (subject) void loadPointAddress(subject.point)
  else clearPointAddress()
  if (panelCollapsed.value) {
    panelCollapsed.value = false
    return
  }
  void nextTick(focusSubject)
}

function selectTab(key: string): void {
  if (key !== 'me' && key !== 'device' && key !== 'track') return
  if (active.value?.key === key) return
  openSubject({ key })
}

function selectPoint(index: number): void {
  openSubject({ key: 'track', index })
}

function stepPoint(delta: number): void {
  const current = selectedTrackIndex.value
  if (current == null) return
  openSubject({
    key: 'track',
    index: Math.min(Math.max(current + delta, 0), trackPoints.value.length - 1),
  })
}

function selectFromList(index: number): void {
  listOpen.value = false
  listCollapsed.value = false
  selectPoint(index)
}

function toggleList(): void {
  if (listOpen.value) {
    listOpen.value = false
    return
  }
  listCollapsed.value = false
  listOpen.value = true
}

function openDevicePanel(): void {
  openSubject({ key: 'device' })
}

function openMePanel(): void {
  openSubject({ key: 'me' })
}

function collapseSheets(): void {
  if (listOpen.value) listCollapsed.value = true
  else panelCollapsed.value = true
}

function onMapInteraction(): void {
  collapseSheets()
  if (selectedDate.value != null) return
  pillCue.value = true
  pillCueAlt.value = !pillCueAlt.value
}

const selfStatus = useSelfLocationStatus(realtime, t)
const canRetryRealtime = selfStatus.canRetry

const activeIsMe = computed(() => active.value?.key === 'me')

const activeTitle = computed(() => {
  if (!activeIsMe.value) return activeSubject.value?.time
  return selfStatus.titleText.value
})

const activeAddress = computed(() => {
  const subject = activeIsMe.value ? meSubject.value : activeSubject.value
  return subject ? pointAddress.value || formatTrackPoint(subject.point) : ''
})

const activeAddressPending = computed(() =>
  activeIsMe.value && !meSubject.value ? false : pointAddressPending.value,
)

const navigating = shallowRef(false)
const amapFallbackUrl = shallowRef<string | null>(null)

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
        name: subject.addressName || pointAddress.value || undefined,
        address: pointAddress.value || undefined,
      })
      if (result.ok) return
    }
    amapFallbackUrl.value = buildAmapNavigationUrl(subject.point, myMarker.value)
  } finally {
    navigating.value = false
  }
}

function resetPointSelection(): void {
  selection.value = null
  panelCollapsed.value = true
  listOpen.value = false
  focus.value = null
  clearPointAddressCache()
}

watch(selectedDate, resetPointSelection)

function showEmptyToast(): void {
  showToast(t('device.noTrackForDate'), { type: 'info' })
}

onUnmounted(() => {
  clearPointAddress()
})

watch(
  () => trackState.value.data,
  () => {
    if (trackState.value.status !== 'success') {
      selection.value = null
      panelCollapsed.value = true
      focus.value = null
      return
    }
    if (awaitingDate.value !== selectedDate.value) return
    if (trackPoints.value.length === 0) showEmptyToast()
    awaitingDate.value = null
  },
)

function openCalendar(): void {
  calendarCollapsed.value = false
  calendarOpen.value = true
}

function confirmDate(date: string): void {
  const unchanged = date === selectedDate.value
  awaitingDate.value = date
  selectedDate.value = date
  calendarOpen.value = false
  if (unchanged && trackState.value.status === 'success' && trackPoints.value.length === 0) {
    showEmptyToast()
    awaitingDate.value = null
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.trackRecords')" />
    <main class="map-viewport">
      <div class="absolute left-1/2 top-3 z-10 -translate-x-1/2">
        <button
          type="button"
          class="date-pill press h-9 flex flex-none items-center space-x-1.5 rounded-full px-4 shadow-lg focus-visible:ring-2 focus-visible:ring-primary/40"
          :class="[
            dateMissing ? 'bg-danger text-danger-text' : 'bg-surface-elevated text-text-primary',
            pillCue ? (pillCueAlt ? 'date-pill-cue-b' : 'date-pill-cue-a') : null,
          ]"
          :aria-label="t('device.selectDate')"
          @click="openCalendar"
        >
          <span class="i-ph-calendar-blank flex-none" aria-hidden="true" />
          <span class="truncate text-2nd-body font-medium">{{ dateLabel }}</span>
        </button>
      </div>
      <div v-if="!sheetExpanded" class="absolute right-4 top-14 z-20 flex flex-col space-y-3">
        <MapRailButton
          icon="i-ph-list-dashes"
          :label="t('device.trackPointsShort')"
          :aria-label="t('device.trackPoints')"
          aria-haspopup="dialog"
          :aria-expanded="listOpen"
          :disabled="trackState.status !== 'success'"
          @click="toggleList"
        />
        <MapRailButton
          v-if="deviceId != null"
          icon="i-ph-sliders-horizontal"
          :label="t('device.trackSettingShort')"
          :aria-label="t('device.fenceAlertSetting')"
          aria-haspopup="dialog"
          @click="settingOpen = true"
        />
      </div>

      <QueryState
        :status="trackState.status"
        :error="trackState.error"
        :optional="selectedDate == null"
        @retry="reloadTrack()"
      >
        <MapCanvas
          :center="center"
          :marker="recent"
          :marker-avatar="device?.avatar ?? null"
          :marker-name="device?.nick ?? ''"
          :me="myMarker"
          :track="trackPoints"
          :selected-track-index="selectedTrackIndex"
          :focus="focus"
          :bottom-inset="bottomInset"
          @select-track-point="selectPoint"
          @device-marker-click="openDevicePanel"
          @me-marker-click="openMePanel"
          @my-location-click="openMePanel"
          @map-interaction="onMapInteraction"
        />
        <Transition name="sheet">
          <MapPointPanel
            v-if="active"
            ref="panel"
            v-model:collapsed="panelCollapsed"
            :hidden="listOpen"
            :tabs="tabs"
            :active="active?.key ?? ''"
            :title="activeTitle"
            :address="activeAddress"
            :address-pending="activeAddressPending"
            :rows="activeRows"
            :step="activeSubject?.step ?? null"
            @select="selectTab"
            @previous="stepPoint(-1)"
            @next="stepPoint(1)"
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
      </QueryState>

      <TrackPointDrawer
        v-model:open="listOpen"
        v-model:collapsed="listCollapsed"
        :points="trackPoints"
        :selected-index="selectedTrackIndex"
        :date-label="dateLabel"
        @select="selectFromList"
      />

      <TrackCalendarModal
        :open="calendarOpen"
        v-model:collapsed="calendarCollapsed"
        :value="selectedDate"
        @cancel="calendarOpen = false"
        @confirm="confirmDate"
      />
    </main>

    <FrequencySettingModal
      v-if="settingOpen"
      :device-id="deviceId"
      :config="FENCE_ALERT_SETTING"
      @cancel="settingOpen = false"
    />

    <AmapNavigationFrame
      v-if="amapFallbackUrl !== null"
      :url="amapFallbackUrl"
      @close="amapFallbackUrl = null"
    />
  </div>
</template>

<style scoped>
.date-pill-cue-a {
  animation: date-pill-cue-a 460ms var(--ease-out);
}

.date-pill-cue-b {
  animation: date-pill-cue-b 460ms var(--ease-out);
}

@keyframes date-pill-cue-a {
  0% {
    transform: translateX(calc(-6 * var(--ui-unit)));
  }

  25% {
    transform: translateX(calc(5 * var(--ui-unit)));
  }

  50% {
    transform: translateX(calc(-3 * var(--ui-unit)));
  }

  75% {
    transform: translateX(calc(2 * var(--ui-unit)));
  }
}

@keyframes date-pill-cue-b {
  0% {
    transform: translateX(calc(-6 * var(--ui-unit)));
  }

  25% {
    transform: translateX(calc(5 * var(--ui-unit)));
  }

  50% {
    transform: translateX(calc(-3 * var(--ui-unit)));
  }

  75% {
    transform: translateX(calc(2 * var(--ui-unit)));
  }
}

@media (prefers-reduced-motion: reduce) {
  .date-pill-cue-a,
  .date-pill-cue-b {
    animation: none;
  }
}
</style>
