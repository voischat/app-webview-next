<script setup lang="ts">
import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import { useResizeObserver } from '@vueuse/core'
import {
  computed,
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
import MapCanvas from '~/components/device/MapCanvas.vue'
import MapPointPanel from '~/components/device/MapPointPanel.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { useAMap, type AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { usePageBack } from '~/composables/usePageBack'
import { createPageLocationSource, useRealtimeLocation } from '~/composables/useRealtimeLocation'
import { useSelfLocationStatus } from '~/composables/useSelfLocationStatus'
import { useFormValidation } from '~/composables/useFormValidation'
import { useToast } from '~/composables/useToast'
import { featureSupported } from '~/bridge/feature-bridge'
import { navigateTo } from '~/bridge/navigation-bridge'
import { deleteDeviceFence, getDeviceFence, setDeviceFence, type DeviceFence } from '~/api/device'
import { MAX_NAME_LENGTH, nameSchema } from '~/utils/field-schema'
import { object } from 'valibot'
import { openExternalUrl } from '~/utils/external-navigation'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { buildAmapNavigationUrl } from '~/utils/geo/shared-points'
import { toMapPoint } from '~/utils/geo/track'

const DEFAULT_CENTER: AMapPoint = { lng: 114.0668, lat: 22.6305 }
const MIN_RADIUS = 200
const MAX_RADIUS = 1000
const RADIUS_STEP = 50
const DRAWER_PEEK = 44

type PanelKey = 'fence' | 'old' | 'me'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const queryCache = useQueryCache()
const { goBack } = usePageBack()
const { showToast } = useToast()
const { reverseGeocode } = useAMap()

const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state, refetch: reload } = useQuery({
  key: () => ['device-management', 'device', 'fence', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceFence(deviceId.value)
  },
})

const fence = computed<DeviceFence | null>(() => state.value.data ?? null)

const deviceRealtime = useDeviceRealtimeLocation(deviceId, { poll: false })
const deviceFix = deviceRealtime.lastFix
const deviceMapPoint = computed(() => (deviceFix.value ? toMapPoint(deviceFix.value) : null))

const center = shallowRef<AMapPoint | null>(null)
const pending = shallowRef<AMapPoint | null>(null)
const editing = shallowRef(false)
const fitNonce = shallowRef(0)
const radius = shallowRef(300)
const picked = shallowRef(false)
const deleteConfirmation = shallowRef(false)
const removeError = shallowRef('')

const fenceSchema = computed(() =>
  object({
    name: nameSchema({
      required: t('device.fenceNameRequired'),
      tooLong: t('validation.nameTooLong', { max: MAX_NAME_LENGTH }),
      singleLine: t('validation.nameSingleLine'),
    }),
  }),
)

const { data, errors, submitError, resetErrors, validate, validateField } = useFormValidation(
  fenceSchema,
  { name: '' },
)

const addresses = shallowRef(new Map<string, string>())
const pendingAddresses = new Set<string>()

let seededDeviceId: number | null = null

function seedFence(stored: DeviceFence): void {
  const storedCenter = { lng: stored.lng, lat: stored.lat }
  center.value = storedCenter
  radius.value = stored.radius
  data.value.name = stored.name
  void showAddress(storedCenter)
}

function seedFix(fix: AMapPoint): void {
  if (pending.value || picked.value) return
  const point = { lng: fix.lng, lat: fix.lat }
  center.value = point
  void showAddress(point)
}

watch(
  () => [state.value.data, deviceRealtime.state.value.status, deviceMapPoint.value] as const,
  ([data, status, fix]) => {
    if (deviceId.value == null || seededDeviceId === deviceId.value) return
    if (data === undefined) return
    if (data) {
      seededDeviceId = deviceId.value
      seedFence(data)
      return
    }
    if (fix) {
      seededDeviceId = deviceId.value
      seedFix(fix)
      return
    }
    if (status === 'error') seededDeviceId = deviceId.value
  },
  { immediate: true },
)

watch(
  () => state.value.status,
  (status) => {
    if (status !== 'success') return
    editing.value = fence.value == null
  },
  { immediate: true },
)

onMounted(() => {
  showToast(t('device.fencePickHint'), { type: 'info' })
})

const mapCenter = computed(() => center.value ?? deviceMapPoint.value ?? DEFAULT_CENTER)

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

const panelTabs = computed(() => {
  const tabs: { key: PanelKey; label: string }[] = [
    { key: 'fence', label: t('device.fenceLocation') },
  ]
  if (fence.value && pending.value) {
    tabs.push({ key: 'old', label: t('device.fenceOldLocation') })
  }
  tabs.push({ key: 'me', label: t('device.myLocation') })
  return tabs
})
const activePanel = shallowRef<PanelKey>('fence')
const panelCollapsed = shallowRef(false)
const panelRef = useTemplateRef<ComponentPublicInstance>('panel')
const panelEl = computed(() =>
  panelRef.value?.$el instanceof HTMLElement ? panelRef.value.$el : null,
)
const drawerHeight = shallowRef(0)
useResizeObserver(panelEl, () => {
  drawerHeight.value = panelEl.value ? Math.ceil(panelEl.value.getBoundingClientRect().height) : 0
})
const panelBottomInset = computed(
  () => (panelCollapsed.value ? DRAWER_PEEK : drawerHeight.value) + 12,
)

watch(
  fence,
  (stored) => {
    if (!stored) {
      if (activePanel.value === 'old') activePanel.value = 'fence'
      return
    }
    void showAddress({ lng: stored.lng, lat: stored.lat })
  },
  { immediate: true },
)

watch(pending, (value) => {
  if (!value && activePanel.value === 'old') activePanel.value = 'fence'
})

function selectPanel(key: string): void {
  if (key !== 'fence' && key !== 'old' && key !== 'me') return
  if (key === 'old' && !(fence.value && pending.value)) return
  activePanel.value = key
}

function openSelfPanel(): void {
  activePanel.value = 'me'
  panelCollapsed.value = false
}

const shownPoint = computed(() => pending.value ?? center.value)

const fenceRows = computed(() => [
  { label: t('device.fenceRadius'), value: t('device.fenceRadiusValue', { n: radius.value }) },
])

const oldPoint = computed<AMapPoint | null>(() => {
  const stored = fence.value
  return stored ? { lng: stored.lng, lat: stored.lat } : null
})

const oldSubject = computed<MapSubject | null>(() => {
  const stored = fence.value
  const point = oldPoint.value
  if (!stored || !point) return null
  return {
    key: 'fence',
    label: t('device.fenceOldLocation'),
    point,
    name: stored.name,
    radius: stored.radius,
    coordType: 0,
  }
})

const oldRows = computed(() => (oldSubject.value ? subjectRows(oldSubject.value, t) : []))

const oldAddress = computed(() => {
  const point = oldPoint.value
  if (!point) return ''
  return addresses.value.get(pointKey(point)) || formatPoint(point)
})

const preview = computed<DeviceFence | null>(() => {
  const point = shownPoint.value
  if (!point) return null
  return {
    id: fence.value?.id ?? 0,
    name: data.value.name,
    lng: point.lng,
    lat: point.lat,
    radius: radius.value,
  }
})

const fenceFrom = computed(() =>
  pending.value && center.value ? { ...center.value, radius: fence.value?.radius } : null,
)

const address = computed(() => {
  const point = shownPoint.value
  return point ? (addresses.value.get(pointKey(point)) ?? '') : ''
})

function pointKey(point: AMapPoint): string {
  return `${point.lng},${point.lat}`
}

function formatPoint(point: AMapPoint): string {
  return `${point.lng.toFixed(5)}, ${point.lat.toFixed(5)}`
}

const centerText = computed(() => {
  const point = shownPoint.value
  if (!point) return ''
  return address.value || formatPoint(point)
})

const panelTitle = computed(() => {
  if (activePanel.value === 'me') return myTitle.value
  return ''
})

const panelAddress = computed(() => {
  if (activePanel.value === 'fence') {
    return editing.value ? centerText.value || t('device.fencePickHint') : oldAddress.value
  }
  if (activePanel.value === 'old') return oldAddress.value
  return ''
})

const panelRows = computed(() => {
  if (activePanel.value === 'fence' && editing.value) return fenceRows.value
  if (activePanel.value === 'fence' || activePanel.value === 'old') return oldRows.value
  return meRows.value
})

async function showAddress(point: AMapPoint): Promise<void> {
  const key = pointKey(point)
  if (addresses.value.has(key) || pendingAddresses.has(key)) return
  pendingAddresses.add(key)
  try {
    const next = await reverseGeocode(point)
    const cache = new Map(addresses.value)
    cache.set(key, next)
    addresses.value = cache
  } catch {
  } finally {
    pendingAddresses.delete(key)
  }
}

function pickCenter(point: AMapPoint): void {
  pending.value = point
  editing.value = true
  fitNonce.value += 1
  void showAddress(point)
}

function editFence(): void {
  editing.value = true
}

function cancelEdit(): void {
  pending.value = null
  const stored = fence.value
  if (stored) {
    editing.value = false
    radius.value = stored.radius
    data.value.name = stored.name
    resetErrors()
    submitError.value = ''
  }
  fitNonce.value += 1
}

function stepRadius(delta: number): void {
  radius.value = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, radius.value + delta))
}

const saveMutation = useMutation({
  mutation: async (input: { lat: number; lng: number; radius: number; name: string }) => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    await setDeviceFence(deviceId.value, input)
  },
})

const removeMutation = useMutation({
  mutation: async (geofenceId: number) => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    await deleteDeviceFence(deviceId.value, geofenceId)
  },
})

async function save(): Promise<void> {
  if (saveMutation.isLoading.value) return
  if (pending.value) {
    center.value = pending.value
    pending.value = null
    picked.value = true
  }
  if (!center.value) {
    submitError.value = t('device.fencePickCenterRequired')
    return
  }
  const isValid = await validate()
  if (!isValid) return
  try {
    await saveMutation.mutateAsync({
      lat: center.value.lat,
      lng: center.value.lng,
      radius: radius.value,
      name: data.value.name.trim(),
    })
    resetErrors()
    await queryCache.invalidateQueries({ key: ['device-management'] })
    showToast(t('device.fenceSaved'))
    await goBack()
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : String(error)
  }
}

function askRemoveFence(): void {
  removeError.value = ''
  deleteConfirmation.value = true
}

async function removeFence(): Promise<void> {
  const current = fence.value
  if (!current || removeMutation.isLoading.value) return
  try {
    await removeMutation.mutateAsync(current.id)
    deleteConfirmation.value = false
    await queryCache.invalidateQueries({ key: ['device-management'] })
    showToast(t('device.fenceDeleted'))
    await goBack()
  } catch (error) {
    removeError.value = error instanceof Error ? error.message : String(error)
  }
}

const navigating = shallowRef(false)

async function navigateToFence(): Promise<void> {
  if (navigating.value) return
  const stored = fence.value
  if (!stored) return
  const point = { lng: stored.lng, lat: stored.lat }
  navigating.value = true
  try {
    if (featureSupported('navigate-to') === true) {
      const result = await navigateTo({
        longitude: point.lng,
        latitude: point.lat,
        coordType: 'gcj02',
        name: stored.name || oldAddress.value,
        address: oldAddress.value,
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
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <div class="relative min-h-0 flex-1">
          <MapCanvas
            picker
            :center="pending ?? mapCenter"
            :me="myMarker"
            :fence="preview"
            :fence-from="fenceFrom"
            :fit-nonce="fitNonce"
            :bottom-inset="panelBottomInset"
            @pick="pickCenter"
            @my-location-click="openSelfPanel"
          />

          <MapPointPanel
            ref="panel"
            v-model:collapsed="panelCollapsed"
            :tabs="panelTabs"
            :active="activePanel"
            :title="panelTitle"
            :address="panelAddress"
            :address-pending="false"
            :rows="panelRows"
            @select="selectPanel"
          >
            <template v-if="activePanel === 'fence' && editing">
              <div class="mt-2 flex items-center">
                <button
                  type="button"
                  class="h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
                  aria-label="-50"
                  @click="stepRadius(-RADIUS_STEP)"
                >
                  −
                </button>
                <span class="ml-3 flex-none text-small text-text-secondary">
                  {{ t('device.fenceRadiusValue', { n: MIN_RADIUS }) }}
                </span>
                <input
                  v-model.number="radius"
                  type="range"
                  :min="MIN_RADIUS"
                  :max="MAX_RADIUS"
                  :step="RADIUS_STEP"
                  class="mx-3 min-w-0 flex-1 accent-primary"
                  :aria-label="t('device.fenceRadius')"
                />
                <span class="mr-3 flex-none text-small text-text-secondary">
                  {{ t('device.fenceRadiusValue', { n: MAX_RADIUS }) }}
                </span>
                <button
                  type="button"
                  class="h-9 w-9 flex-none flex items-center justify-center rounded-full bg-surface-muted text-header text-text-primary"
                  aria-label="+50"
                  @click="stepRadius(RADIUS_STEP)"
                >
                  +
                </button>
              </div>
              <label class="mt-2 min-h-12 flex items-center rounded-standard bg-surface-muted px-4">
                <span class="flex-none text-2nd-body text-text-secondary">
                  {{ t('device.fenceName') }}
                </span>
                <input
                  v-model="data.name"
                  type="text"
                  class="ml-3 min-w-0 flex-1 bg-transparent text-right text-body outline-none placeholder:text-text-secondary"
                  :maxlength="MAX_NAME_LENGTH"
                  :placeholder="t('device.fenceNamePlaceholder')"
                  :aria-label="t('device.fenceName')"
                  @input="validateField('name')"
                />
              </label>
              <FormFieldError :message="errors.name" />

              <FormFieldError :message="submitError" />
              <div v-if="fence || pending" class="mt-3 flex space-x-3">
                <button
                  type="button"
                  class="h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium"
                  @click="cancelEdit"
                >
                  {{ t('modal.cancel') }}
                </button>
                <button
                  type="button"
                  class="h-12 flex-1 rounded-button bg-primary text-primary-text text-header font-medium disabled:bg-primary-disabled disabled:text-primary-disabled-text"
                  :disabled="saveMutation.isLoading.value"
                  @click="save"
                >
                  {{ saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
                </button>
              </div>
              <button
                v-else
                type="button"
                class="mt-3 btn-primary"
                :disabled="saveMutation.isLoading.value"
                @click="save"
              >
                {{ saveMutation.isLoading.value ? t('device.saving') : t('device.fenceSave') }}
              </button>

              <button
                v-if="fence"
                type="button"
                class="mt-3 btn-danger"
                :disabled="removeMutation.isLoading.value"
                @click="askRemoveFence"
              >
                {{ t('device.fenceDelete') }}
              </button>
            </template>
            <template v-if="activePanel === 'fence' && !editing" #actions>
              <button
                type="button"
                class="h-12 flex-1 rounded-button bg-surface-muted text-2nd-body font-medium"
                @click="editFence"
              >
                {{ t('device.edit') }}
              </button>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="navigateToFence"
              >
                {{ t('device.navigateTo') }}
              </button>
            </template>
            <template v-if="activePanel === 'me' && canRetryRealtime" #actions>
              <button
                type="button"
                class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
                @click="selfStatus.restart"
              >
                {{ t('error.retry') }}
              </button>
            </template>
          </MapPointPanel>
        </div>
      </QueryState>
    </main>

    <BaseModal
      v-if="deleteConfirmation"
      :title="t('device.fenceDelete')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="removeMutation.isLoading.value ? t('device.saving') : t('modal.confirm')"
      :dismissible="!removeMutation.isLoading.value"
      tone="danger"
      @cancel="deleteConfirmation = false"
      @confirm="removeFence"
    >
      <p>{{ t('device.fenceDeleteConfirm') }}</p>
      <FormFieldError :message="removeError" />
    </BaseModal>
  </div>
</template>
