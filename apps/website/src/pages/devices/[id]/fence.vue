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
import { deleteDeviceFence, getDeviceFence, setDeviceFence, type DeviceFence } from '~/api/device'
import { MAX_NAME_LENGTH, nameSchema } from '~/utils/field-schema'
import { object } from 'valibot'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { toMapPoint } from '~/utils/geo/track'

const DEFAULT_CENTER: AMapPoint = { lng: 114.0668, lat: 22.6305 }
const MIN_RADIUS = 200
const MAX_RADIUS = 1000
const RADIUS_STEP = 50
const DRAWER_PEEK = 44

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

const panelTabs = computed(() => [
  { key: 'fence' as const, label: t('device.fenceTitle') },
  { key: 'me' as const, label: t('device.myLocation') },
])
const activePanel = shallowRef<'fence' | 'me'>('fence')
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

function selectPanel(key: string): void {
  if (key !== 'fence' && key !== 'me') return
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

async function showAddress(point: AMapPoint): Promise<void> {
  const key = pointKey(point)
  if (addresses.value.has(key)) return
  try {
    const next = await reverseGeocode(point)
    const cache = new Map(addresses.value)
    cache.set(key, next)
    addresses.value = cache
  } catch {}
}

function pickCenter(point: AMapPoint): void {
  pending.value = point
  void showAddress(point)
}

function confirmPick(): void {
  if (!pending.value) return
  center.value = pending.value
  pending.value = null
  picked.value = true
  fitNonce.value += 1
  submitError.value = ''
}

function cancelPick(): void {
  pending.value = null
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
</script>

<template>
  <div class="page">
    <PageHeader :title="t('device.fenceTitle')" />

    <main class="fixed inset-x-0 top-14 bottom-0 flex flex-col">
      <QueryState :status="state.status" :error="state.error" @retry="reload()">
        <div class="relative min-h-0 flex-1">
          <MapCanvas
            picker
            :center="pending ?? mapCenter"
            :me="myMarker"
            :fence="preview"
            :fence-from="fenceFrom"
            :anchor="pending"
            :fit-nonce="fitNonce"
            :bottom-inset="panelBottomInset"
            @pick="pickCenter"
            @my-location-click="openSelfPanel"
          >
            <template #anchor-popup>
              <div class="w-28 rounded-standard bg-surface-elevated p-2 shadow-xl">
                <p class="text-small font-medium">{{ t('device.fenceSetCenterConfirm') }}</p>
                <div class="mt-2 flex space-x-2">
                  <button
                    type="button"
                    class="h-11 flex-1 rounded-small bg-surface-muted text-small"
                    @click="cancelPick"
                  >
                    {{ t('modal.cancel') }}
                  </button>
                  <button
                    type="button"
                    class="h-11 flex-1 rounded-small bg-primary text-primary-text text-small"
                    @click="confirmPick"
                  >
                    {{ t('modal.confirm') }}
                  </button>
                </div>
              </div>
            </template>
          </MapCanvas>

          <MapPointPanel
            ref="panel"
            v-model:collapsed="panelCollapsed"
            :tabs="panelTabs"
            :active="activePanel"
            :title="activePanel === 'me' ? myTitle : ''"
            :address="activePanel === 'fence' ? centerText || t('device.fencePickHint') : ''"
            :address-pending="false"
            :rows="activePanel === 'fence' ? fenceRows : meRows"
            @select="selectPanel"
          >
            <template v-if="activePanel === 'fence'">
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
              <button
                type="button"
                class="mt-3 btn-primary"
                :disabled="saveMutation.isLoading.value || pending !== null"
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

          <section
            class="absolute left-0 right-0 top-0 z-2 rounded-b-[28px] bg-surface-elevated px-4 pb-4 pt-3 shadow-lg"
          >
            <div class="flex items-center">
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
          </section>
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
