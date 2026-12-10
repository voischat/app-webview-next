<script setup lang="ts">
import { getLocalTimeZone, parseDate, today } from '@internationalized/date'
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
import { getDeviceDetail, getDeviceTrack } from '~/utils/device-api'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/map-subjects'
import { buildAmapNavigationUrl } from '~/utils/shared-points'
import { buildDayTrack, formatTrackPoint, formatTrackTime, toMapPoint } from '~/utils/track'

/** Fallback center (Shenzhen) while there is no fix and no track point yet. */
const DEFAULT_CENTER: AMapPoint = { lng: 114.0668, lat: 22.6305 }

const route = useRoute()
const { t } = useI18n({ useScope: 'global' })
/** Native opens the date picker as the page appears, today preselected. */
const calendarOpen = shallowRef(true)
const selectedDate = shallowRef(today(getLocalTimeZone()).toString())
const awaitingDate = shallowRef<string | null>(null)
/** The date pill only appears once a day has actually been confirmed. */
const dateConfirmed = shallowRef(false)

const deviceId = computed(() => parseRouteParamId(route.params.id))

/** Same key as the device-detail page, so the avatar pin shares its cache. */
const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})
const device = computed(() => deviceState.value.data ?? null)

/** The device's own fix, polled; a failure must not blank the track page. */
const deviceRealtime = useDeviceRealtimeLocation(deviceId)
const deviceFix = deviceRealtime.lastFix

const { state: trackState, refetch: reloadTrack } = useQuery({
  key: () => ['device-management', 'device', 'track', deviceId.value, selectedDate.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceTrack(deviceId.value, selectedDate.value)
  },
})

const recent = computed(() => {
  const point = deviceFix.value
  return point ? toMapPoint(point) : null
})
const trackPoints = computed(() => buildDayTrack(trackState.value.data ?? []))
/** The user's pick; null until a marker, a tab or the list chooses one. */
const selection = shallowRef<{ key: 'me' | 'device' | 'track'; index?: number } | null>(null)
/**
 * What the sheet shows before any pick, in the page's order of interest: the
 * day's last point, the device, then the phone.
 */
const defaultSelection = computed(() => {
  if (trackPoints.value.length > 0)
    return { key: 'track' as const, index: trackPoints.value.length - 1 }
  if (deviceFix.value) return { key: 'device' as const }
  if (realtime.point.value) return { key: 'me' as const }
  return null
})
const active = computed(() => selection.value ?? defaultSelection.value)
/**
 * The two sheets have no closed state once a subject exists: the coordinate
 * sheet starts as the strip at the map's bottom, and a map interaction folds
 * whichever is open back down.
 */
const panelCollapsed = shallowRef(true)
const listCollapsed = shallowRef(false)
const focus = shallowRef<AMapPoint | null>(null)
/**
 * What covers the map while a sheet is open: the rendered sheet, flush with the
 * map's bottom edge. It grows with the tab, step and action rows, so it is
 * measured after each change; jsdom has no layout, hence the fallback.
 */
const FALLBACK_PANEL_HEIGHT = 404
const focusInsets = shallowRef({ top: 0, bottom: FALLBACK_PANEL_HEIGHT })
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')

/** The panel's rendered height, or the fallback when it has not painted yet. */
function panelHeight(): number {
  const element = panelRef.value?.$el
  if (!(element instanceof HTMLElement)) return FALLBACK_PANEL_HEIGHT
  const { height } = element.getBoundingClientRect()
  return height > 0 ? height : FALLBACK_PANEL_HEIGHT
}
const listOpen = shallowRef(false)
const {
  address: pointAddress,
  pending: pointAddressPending,
  load: loadPointAddress,
  clear: clearPointAddress,
  clearCache: clearPointAddressCache,
} = usePointAddress()

/** The date the map shows, as native's `M/d` tag. */
const dateLabel = computed(() => {
  const date = parseDate(selectedDate.value)
  return `${date.month}/${date.day}`
})

/**
 * The first fix after entry places the camera when the day has no track; later
 * polls move only the dot, so the user's pan and zoom survive. A device change
 * drops the frozen target.
 */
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

/**
 * The shared map chrome draws its locate-me button and viewer dot from the
 * phone's own fix, so this page has to provide one; the device's dot comes
 * from the realtime poll.
 */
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
  const list: { key: 'me' | 'device' | 'track'; label: string }[] = []
  if (meSubject.value) list.push({ key: 'me', label: meSubject.value.label })
  if (deviceSubject.value) list.push({ key: 'device', label: deviceSubject.value.label })
  if (trackSubjects.value.length > 0) list.push({ key: 'track', label: t('device.trackLocation') })
  return list
})

const activeRows = computed(() => (activeSubject.value ? subjectRows(activeSubject.value, t) : []))

/** The track point the map and the drawer highlight; null on another tab. */
const selectedTrackIndex = computed(() => {
  if (active.value?.key !== 'track' || trackPoints.value.length === 0) return null
  return active.value.index ?? trackPoints.value.length - 1
})

/** An open sheet owns the map bottom; the rail waits until both are folded. */
const sheetExpanded = computed(
  () =>
    (activeSubject.value != null && !panelCollapsed.value) ||
    (listOpen.value && !listCollapsed.value),
)

/** Puts the shown subject mid-band; the sheet's height sets the band's bottom. */
function focusSubject(): void {
  const subject = activeSubject.value
  if (!subject) return
  focusInsets.value = { top: 0, bottom: panelHeight() }
  focus.value = { lng: subject.point.lng, lat: subject.point.lat }
}

// Unfolding from the strip brings the shown subject back into the band.
watch(panelCollapsed, (value, was) => {
  if (!was || value) return
  void nextTick(focusSubject)
  const subject = activeSubject.value
  if (subject) void loadPointAddress(subject.point)
})

function openSubject(next: { key: 'me' | 'device' | 'track'; index?: number }): void {
  const subject = subjectAt(next)
  if (!subject) return
  selection.value = next
  // The coordinate sheet replaces the point list, which only opens while it is folded.
  listOpen.value = false
  void loadPointAddress(subject.point)
  if (panelCollapsed.value) {
    // Unfolding runs the watcher above, which measures and focuses the new subject.
    panelCollapsed.value = false
    return
  }
  // The focus band depends on the sheet this subject renders, so measure it first.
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

/** The rail's 轨迹点 tool: the list opens over the folded sheet, or packs up. */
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

/** Whichever sheet is open folds back down to its strip when the map is used. */
function collapseSheets(): void {
  if (listOpen.value) listCollapsed.value = true
  else panelCollapsed.value = true
}

/** 导航到 TA: opens AMap's route planner, with the phone's fix as the start when known. */
function navigateToPoint(): void {
  const point = activeSubject.value?.point
  if (!point) return
  openExternalUrl(buildAmapNavigationUrl(point, myMarker.value))
}

/** A new day folds the sheet back to its strip and shows that day's last point. */
function resetPointSelection(): void {
  selection.value = null
  panelCollapsed.value = true
  listOpen.value = false
  focus.value = null
  clearPointAddressCache()
}

watch(selectedDate, resetPointSelection)

/**
 * An empty day reports through the bottom toast native uses, which times out on
 * its own: the map stays bare afterwards instead of holding a floating pill.
 */
const emptyToast = shallowRef(false)
let emptyToastTimer: ReturnType<typeof setTimeout> | undefined

function showEmptyToast(): void {
  emptyToast.value = true
  clearTimeout(emptyToastTimer)
  emptyToastTimer = setTimeout(() => {
    emptyToast.value = false
  }, 2600)
}

onUnmounted(() => {
  clearTimeout(emptyToastTimer)
  clearPointAddress()
})

watch(
  () => trackState.value.status,
  (status) => {
    if (status !== 'success') {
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

function confirmDate(date: string): void {
  const unchanged = date === selectedDate.value
  awaitingDate.value = date
  selectedDate.value = date
  dateConfirmed.value = true
  calendarOpen.value = false
  // Confirming the same day keeps the query key, so the watcher never fires and
  // an empty day would stay silent; report it here instead.
  if (unchanged && trackState.value.status === 'success' && trackPoints.value.length === 0) {
    showEmptyToast()
    awaitingDate.value = null
  }
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.trackRecords')">
      <template #action>
        <button
          type="button"
          class="absolute right-3 top-1/2 h-11 w-11 -translate-y-1/2 flex items-center justify-center text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-label="t('device.selectDate')"
          @click="calendarOpen = true"
        >
          <span class="i-ph-calendar-blank text-title" aria-hidden="true" />
        </button>
      </template>
    </PageHeader>
    <main class="map-viewport">
      <span
        v-if="dateConfirmed"
        class="absolute right-4 top-3 z-20 h-8 flex items-center rounded-full bg-surface-elevated px-3 text-2nd-body shadow-lg"
      >
        {{ dateLabel }}
      </span>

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
          :aria-label="t('device.trackSetting')"
          :to="`/devices/${deviceId}/track-setting`"
        />
      </div>

      <QueryState :status="trackState.status" :error="trackState.error" @retry="reloadTrack()">
        <MapCanvas
          :center="center"
          :marker="recent"
          :marker-avatar="device?.avatar ?? null"
          :marker-name="device?.nick ?? ''"
          :me="myMarker"
          :track="trackPoints"
          :selected-track-index="selectedTrackIndex"
          :focus="focus"
          :focus-insets="focusInsets"
          @select-track-point="selectPoint"
          @device-marker-click="openDevicePanel"
          @me-marker-click="openMePanel"
          @map-interaction="collapseSheets"
        />
        <Transition name="sheet">
          <MapPointPanel
            v-if="activeSubject"
            ref="panel"
            v-model:collapsed="panelCollapsed"
            :hidden="listOpen"
            :tabs="tabs"
            :active="active?.key ?? ''"
            :title="activeSubject.time"
            :address="pointAddress || formatTrackPoint(activeSubject.point)"
            :address-pending="pointAddressPending"
            :rows="activeRows"
            :step="activeSubject.step ?? null"
            @select="selectTab"
            @previous="stepPoint(-1)"
            @next="stepPoint(1)"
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
        <p
          v-if="emptyToast"
          class="absolute bottom-6 left-4 right-4 z-10 mx-auto max-w-sm rounded-standard bg-surface-elevated px-4 py-3 text-center text-2nd-body text-text-secondary shadow-lg"
        >
          {{ t('device.noTrackForDate') }}
        </p>
      </QueryState>

      <TrackPointDrawer
        v-model:open="listOpen"
        v-model:collapsed="listCollapsed"
        :points="trackPoints"
        :selected-index="selectedTrackIndex"
        :date-label="dateLabel"
        @select="selectFromList"
      />
    </main>

    <TrackCalendarModal
      :open="calendarOpen"
      :value="selectedDate"
      @cancel="calendarOpen = false"
      @confirm="confirmDate"
    />
  </div>
</template>
