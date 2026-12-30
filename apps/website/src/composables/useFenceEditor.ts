import { useMutation, useQuery, useQueryCache } from '@pinia/colada'
import {
  computed,
  getCurrentInstance,
  provide,
  shallowRef,
  watch,
  type InjectionKey,
  type Ref,
} from 'vue'
import { deleteDeviceFence, getDeviceFence, setDeviceFence, type DeviceFence } from '~/api/device'
import { useAMap, type AMapPoint } from '~/composables/useAMap'
import { useDeviceRealtimeLocation } from '~/composables/useDeviceRealtimeLocation'
import { useFormValidation } from '~/composables/useFormValidation'
import { useToast } from '~/composables/useToast'
import { MAX_NAME_LENGTH, nameSchema } from '~/utils/field-schema'
import { object } from 'valibot'
import { subjectRows, type MapSubject } from '~/utils/geo/map-subjects'
import { toMapPoint } from '~/utils/geo/track'
import { userErrorMessage } from '~/utils/user-error'

const DEFAULT_CENTER: AMapPoint = { lng: 114.0668, lat: 22.6305 }
export const MIN_RADIUS = 200
export const MAX_RADIUS = 1000

export const FENCE_EDITOR_KEY: InjectionKey<FenceEditor> = Symbol('fence-editor')

const COORD_EPSILON = 1e-5

function sameCoord(a: number, b: number): boolean {
  return Math.abs(a - b) < COORD_EPSILON
}

type Translate = (key: string, named?: Record<string, string | number>) => string

export function useFenceEditor(deviceId: Ref<number | null>, t: Translate) {
  const queryCache = useQueryCache()
  const { showToast } = useToast()
  const { reverseGeocode } = useAMap()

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
  const radius = shallowRef(300)
  const picked = shallowRef(false)
  const deleteConfirmation = shallowRef(false)
  const removeError = shallowRef('')
  const nameDraft = shallowRef<string | null>(null)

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
    nameDraft.value = null
    void showAddress(storedCenter)
  }

  function seedFix(fix: AMapPoint): void {
    if (pending.value || picked.value) return
    const point = { lng: fix.lng, lat: fix.lat }
    center.value = point
    void showAddress(point)
  }

  watch(
    () => [state.value.data, deviceMapPoint.value] as const,
    ([data, fix]) => {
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
      }
    },
    { immediate: true },
  )

  const mapCenter = computed(() => center.value ?? deviceMapPoint.value ?? DEFAULT_CENTER)

  const shownPoint = computed(() => pending.value ?? center.value)

  const fenceRows = computed(() => [])

  const dirty = computed(() => {
    const stored = fence.value
    if (!stored) return center.value != null || pending.value != null
    const name = (nameDraft.value ?? data.value.name).trim()
    return (
      pending.value != null ||
      center.value == null ||
      !sameCoord(center.value.lng, stored.lng) ||
      !sameCoord(center.value.lat, stored.lat) ||
      radius.value !== stored.radius ||
      (name !== '' && name !== stored.name)
    )
  })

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
    void showAddress(point)
  }

  function editFence(): void {
    editing.value = true
  }

  function cancelEdit(): void {
    if (saveMutation.isLoading.value || removeMutation.isLoading.value) return
    pending.value = null
    const stored = fence.value
    if (stored) {
      center.value = { lng: stored.lng, lat: stored.lat }
      editing.value = false
      radius.value = stored.radius
      data.value.name = stored.name
      nameDraft.value = null
      resetErrors()
      submitError.value = ''
    }
  }

  function setRadius(value: number): void {
    radius.value = Math.min(MAX_RADIUS, Math.max(MIN_RADIUS, Math.round(value)))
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
    if (saveMutation.isLoading.value || removeMutation.isLoading.value) return
    if (nameDraft.value != null) {
      data.value.name = nameDraft.value
      nameDraft.value = null
    }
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
      editing.value = false
      showToast(t('device.fenceSaved'))
    } catch (error) {
      submitError.value = userErrorMessage(
        error instanceof Error ? error : null,
        t('error.networkError'),
      )
    }
  }

  function askRemoveFence(): void {
    removeError.value = ''
    deleteConfirmation.value = true
  }

  async function removeFence(): Promise<void> {
    const current = fence.value
    if (!current || removeMutation.isLoading.value || saveMutation.isLoading.value) return
    try {
      await removeMutation.mutateAsync(current.id)
      deleteConfirmation.value = false
      queryCache.setQueryData(['device-management', 'device', 'fence', deviceId.value], null)
      pending.value = null
      center.value = null
      picked.value = false
      radius.value = 300
      data.value.name = ''
      nameDraft.value = null
      resetErrors()
      submitError.value = ''
      editing.value = false
      await queryCache.invalidateQueries({ key: ['device-management'] })
      showToast(t('device.fenceDeleted'))
    } catch (error) {
      removeError.value = userErrorMessage(
        error instanceof Error ? error : null,
        t('error.networkError'),
      )
    }
  }

  const editor = {
    state,
    reload,
    fence,
    pending,
    editing,
    radius,
    data,
    nameDraft,
    errors,
    submitError,
    validateField,
    mapCenter,
    preview,
    fenceFrom,
    centerText,
    dirty,
    oldAddress,
    oldRows,
    fenceRows,
    showAddress,
    pickCenter,
    editFence,
    cancelEdit,
    setRadius,
    saveMutation,
    removeMutation,
    save,
    removeFence,
    askRemoveFence,
    deleteConfirmation,
    removeError,
  }

  if (getCurrentInstance()) provide(FENCE_EDITOR_KEY, editor)

  return editor
}

export type FenceEditor = ReturnType<typeof useFenceEditor>
