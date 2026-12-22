<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useAMap,
  type AMapApi,
  type AMapCircle,
  type AMapClickEvent,
  type AMapMap,
  type AMapMarker,
  type AMapMassMarks,
  type AMapOverlay,
  type AMapPoint,
} from '~/composables/useAMap'
import ringUrl from '~/assets/map/icon_user_share_location_circle.png'
import devicePinUrl from '~/assets/map/ic_location_marker.png'
import compassUrl from '~/assets/map/ic_compass.png'
import myLocationUrl from '~/assets/map/ic_my_location.png'
import type { DeviceFence } from '~/api/device'
import { boundsOf, distanceMeters } from '~/utils/geo/coords'
import { NEAR_ME_RADIUS_METERS } from '~/utils/geo/map-subjects'
import type { TrackMapPoint } from '~/utils/geo/track'

const props = withDefaults(
  defineProps<{
    center: AMapPoint
    marker?: AMapPoint | null
    markerAvatar?: string | null
    markerName?: string
    me?: AMapPoint | null
    fence?: DeviceFence | null
    fenceFrom?: (AMapPoint & { radius?: number }) | null
    anchor?: AMapPoint | null
    fitNonce?: number
    track?: TrackMapPoint[]
    selectedTrackIndex?: number | null
    points?: TrackMapPoint[]
    selectedPointIndex?: number | null
    focus?: AMapPoint | AMapPoint[] | null
    focusInsets?: { top: number; bottom: number }
    picker?: boolean
  }>(),
  {
    focusInsets: () => ({ top: 0, bottom: 300 }),
  },
)

const emit = defineEmits<{
  pick: [point: AMapPoint]
  'select-track-point': [index: number]
  'select-point': [index: number]
  'device-marker-click': []
  'me-marker-click': []
  'fence-click': []
  'map-interaction': []
}>()

const { t } = useI18n({ useScope: 'global' })
const { loadAMap } = useAMap()
const container = useTemplateRef<HTMLDivElement>('container')
const map = shallowRef<AMapMap | null>(null)
const amap = shallowRef<AMapApi | null>(null)
const overlays = shallowRef<AMapOverlay[]>([])
let trackMarks: AMapMassMarks | null = null
let trackPolyline: AMapOverlay | null = null
let selectedTrackMarker: AMapMarker | null = null
let selectedTrackMarkerIndex: number | null = null
let sharedPointOverlays: AMapMarker[] = []
let meMarker: AMapMarker | null = null
let deviceMarker: AMapMarker | null = null
let deviceMarkerAvatar: string | null | undefined
let deviceMarkerName: string | undefined
let lastSelectedPointIndex: number | null = null
const error = shallowRef<string | null>(null)
let fenceCircleForFit: AMapOverlay | null = null
let deviceMarkerForFit: AMapMarker | null = null
let fittedSignature: string | null = null
let meFitPending = false
let meFitIncluded = false
const VIEWER_FIT_AVOID = [80, 120, 80, 80]
const SHARED_FIT_AVOID = [80, 120, 80, 104]
const FOCUS_ZOOM = 16
const FOCUS_MARGIN = 16
const FOCUS_FIT_SIDES = [80, 104]
const EDITOR_FIT_AVOID: [number, number, number, number] = [80, 40, 40, 40]
const EDITOR_PICK_PAN = 32
const EDITOR_CAMERA_DURATION = 450
let lastFitted: { lng: number; lat: number; radius: number } | null = null

const ANCHOR_PREFERRED_SIDE: 'above' | 'below' = 'below'
const ANCHOR_CARD_HEIGHT = 104
const ANCHOR_CARD_WIDTH = 180
const ANCHOR_BOTTOM_CHROME = 32

const anchorPosition = shallowRef<{
  left: number
  top: number
  side: 'above' | 'below'
} | null>(null)

function pointValue(point: AMapPoint): [number, number] {
  return [point.lng, point.lat]
}

function suppressGhostMouseClick(event?: AMapClickEvent): void {
  const origin = event?.originEvent
  if (origin?.type === 'touchend' && origin.cancelable) origin.preventDefault()
}

function onOverlayTap(overlay: AMapMarker | AMapCircle, handler: () => void): void {
  overlay.on('click', (event) => {
    suppressGhostMouseClick(event)
    handler()
  })
}

function updateAnchorPosition(): void {
  const mapValue = map.value
  const point = props.anchor
  const element = container.value
  if (!mapValue || !point || !element) {
    anchorPosition.value = null
    return
  }
  const pixel = mapValue.lngLatToContainer(pointValue(point))
  const x = pixel.getX()
  const y = pixel.getY()
  const width = element.clientWidth
  const height = element.clientHeight
  const alternateSide = ANCHOR_PREFERRED_SIDE === 'above' ? 'below' : 'above'
  const cardTop = (side: 'above' | 'below') => {
    const natural = side === 'above' ? y - 56 : y + 56
    const min = side === 'above' ? 80 + ANCHOR_CARD_HEIGHT : 80
    const max =
      side === 'above'
        ? height - ANCHOR_BOTTOM_CHROME
        : height - ANCHOR_BOTTOM_CHROME - ANCHOR_CARD_HEIGHT
    return { natural, clamped: Math.min(Math.max(natural, min), max) }
  }
  const preferred = cardTop(ANCHOR_PREFERRED_SIDE)
  const alternate = cardTop(alternateSide)
  const useAlternate =
    preferred.clamped !== preferred.natural && alternate.clamped === alternate.natural
  anchorPosition.value = {
    left: Math.min(Math.max(x, 8 + ANCHOR_CARD_WIDTH / 2), width - 8 - ANCHOR_CARD_WIDTH / 2),
    top: useAlternate ? alternate.clamped : preferred.clamped,
    side: useAlternate ? alternateSide : ANCHOR_PREFERRED_SIDE,
  }
}

const anchorStyle = computed(() => {
  const position = anchorPosition.value
  if (!position) return undefined
  return {
    left: `${position.left}px`,
    top: `${position.top}px`,
    transform: position.side === 'above' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
    minWidth: `${ANCHOR_CARD_WIDTH}px`,
  }
})

function deviceMarkerContent(): HTMLElement {
  const root = document.createElement('div')
  root.style.cssText = 'position:relative;width:63px;height:63px'
  root.innerHTML = `<img src="${ringUrl}" alt="" style="position:absolute;left:11.25px;top:11.75px;width:40.5px;height:39.5px">`
  const well = document.createElement('span')
  well.style.cssText =
    'position:absolute;left:13.5px;top:13.5px;width:36px;height:36px;border-radius:50%;overflow:hidden'
  const fallback = document.createElement('span')
  fallback.style.cssText =
    'position:absolute;left:0;top:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;font-size:16px;line-height:1;color:#6b7280;background:#fff'
  fallback.textContent = props.markerName?.trim().slice(0, 1) || '?'
  well.append(fallback)

  const avatar = props.markerAvatar
  if (avatar) {
    const image = document.createElement('img')
    image.alt = ''
    image.style.cssText =
      'position:absolute;left:0;top:0;width:36px;height:36px;border-radius:50%;object-fit:cover;opacity:0;transition:opacity 150ms'
    image.addEventListener('load', () => {
      image.style.opacity = '1'
    })
    image.addEventListener('error', () => {
      image.remove()
    })
    image.src = avatar
    well.append(image)
  }

  root.append(well)
  return root
}

const TRACK_DOT_URL = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">' +
    '<circle cx="24" cy="24" r="21" fill="#fff" stroke="#6b6b6c" stroke-width="6"/>' +
    '</svg>',
)}`

function selectedTrackMarkerContent(index: number): string {
  return (
    `<div data-track-index="${index}" style="width:36px;height:36px;display:flex;align-items:center;justify-content:center">` +
    '<span style="display:block;width:20px;height:20px;border-radius:50%;background:var(--color-primary);box-shadow:0 0 0 3px #fff"></span>' +
    '</div>'
  )
}

function syncMeMarker(me: AMapPoint | null | undefined): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  if (!me) {
    if (meMarker) {
      mapValue.remove([meMarker])
      meMarker = null
    }
    return
  }
  if (!meMarker) {
    meMarker = new amapValue.Marker({
      position: pointValue(me),
      title: t('device.myLocation'),
      content:
        '<div style="width:14px;height:14px;border-radius:50%;background:#2f7bf6;border:3px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.4)"></div>',
      offset: [-10, -10],
      bubble: props.picker,
    })
    if (!props.picker) onOverlayTap(meMarker, () => emit('me-marker-click'))
    mapValue.add([meMarker])
  } else {
    meMarker.setPosition(pointValue(me))
  }
  maybeRefitForMe()
}

function syncDeviceMarker(): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  if (!props.marker) {
    if (deviceMarker) {
      mapValue.remove([deviceMarker])
      deviceMarker = null
      deviceMarkerForFit = null
    }
    return
  }
  if (!deviceMarker) {
    deviceMarker = new amapValue.Marker({
      position: pointValue(props.marker),
      title: t('device.deviceLocation'),
      content: deviceMarkerContent(),
      offset: [-31.5, -31.5],
    })
    onOverlayTap(deviceMarker, () => emit('device-marker-click'))
    deviceMarkerAvatar = props.markerAvatar
    deviceMarkerName = props.markerName
    mapValue.add([deviceMarker])
  } else {
    deviceMarker.setPosition(pointValue(props.marker))
    if (props.markerAvatar !== deviceMarkerAvatar || props.markerName !== deviceMarkerName) {
      deviceMarkerAvatar = props.markerAvatar
      deviceMarkerName = props.markerName
      deviceMarker.setContent(deviceMarkerContent())
    }
  }
  deviceMarkerForFit = deviceMarker
}

function removeOverlays(): void {
  if (map.value && overlays.value.length > 0) map.value.remove(overlays.value)
  overlays.value = []
  trackMarks?.setMap(null)
  trackMarks = null
  trackPolyline = null
  selectedTrackMarker = null
  selectedTrackMarkerIndex = null
  sharedPointOverlays = []
}

function otherPoints(): AMapPoint[] {
  const points: AMapPoint[] = []
  if (props.fence) points.push({ lng: props.fence.lng, lat: props.fence.lat })
  if (props.marker) points.push(props.marker)
  if (props.points) points.push(...props.points)
  if (props.track) points.push(...props.track)
  return points
}

function meIsNear(me: AMapPoint | null | undefined): boolean {
  if (!me) return false
  const others = otherPoints()
  return (
    others.length > 0 &&
    Math.min(...others.map((point) => distanceMeters(me, point))) <= NEAR_ME_RADIUS_METERS
  )
}

function viewerFitSignature(): string {
  return [
    props.fence?.id ?? '',
    (props.points ?? []).map(pointValue).join(';'),
    props.marker ? 'device' : '',
    (props.track ?? []).map(pointValue).join(';'),
    meFitIncluded ? 'me' : '',
  ].join('|')
}

function viewerFitTargets(includeMe: boolean): AMapOverlay[] {
  const targets: AMapOverlay[] = []
  if (fenceCircleForFit) targets.push(fenceCircleForFit)
  if (deviceMarkerForFit) targets.push(deviceMarkerForFit)
  targets.push(...sharedPointOverlays)
  if (trackPolyline) targets.push(trackPolyline)
  else if (selectedTrackMarker) targets.push(selectedTrackMarker)
  if (includeMe && meMarker) targets.push(meMarker)
  return targets
}

function fitViewer(includeMe: boolean): void {
  const mapValue = map.value
  if (!mapValue) return
  const targets = viewerFitTargets(includeMe)
  if (targets.length === 0) return
  const hasPin =
    deviceMarkerForFit != null ||
    sharedPointOverlays.length > 0 ||
    trackPolyline != null ||
    selectedTrackMarker != null ||
    (includeMe && meMarker != null)
  mapValue.setFitView(targets, false, hasPin ? SHARED_FIT_AVOID : VIEWER_FIT_AVOID)
}

function maybeRefitForMe(): void {
  if (!meFitPending || !meIsNear(props.me)) return
  meFitPending = false
  meFitIncluded = true
  fittedSignature = viewerFitSignature()
  fitViewer(true)
}

let centeredPoint: AMapPoint | null = null

function drawOverlays(): void {
  if (!map.value || !amap.value) return
  removeOverlays()
  const center = props.center
  if (!centeredPoint || centeredPoint.lng !== center.lng || centeredPoint.lat !== center.lat) {
    centeredPoint = { lng: center.lng, lat: center.lat }
    if (props.picker && lastFitted) {
      const pixel = map.value.lngLatToContainer(pointValue(center))
      const target = map.value.containerToLngLat(
        new amap.value.Pixel(pixel.getX(), pixel.getY() - EDITOR_PICK_PAN),
      )
      map.value.setCenter([target.lng, target.lat], false, EDITOR_CAMERA_DURATION)
    } else {
      map.value.setCenter(pointValue(center))
    }
  }
  fenceCircleForFit = null
  deviceMarkerForFit = null

  const nextOverlays: AMapOverlay[] = []
  syncDeviceMarker()
  if (props.fenceFrom) {
    if (props.fence) {
      nextOverlays.push(
        new amap.value.Polyline({
          path: [pointValue(props.fenceFrom), pointValue(props.fence)],
          strokeColor: '#6b6b6c',
          strokeWeight: 2,
          strokeOpacity: 1,
          lineJoin: 'round',
          lineCap: 'round',
          strokeStyle: 'dashed',
          strokeDasharray: [6, 6],
        }),
      )
    }
    nextOverlays.push(
      new amap.value.Marker({
        position: pointValue(props.fenceFrom),
        content: `<img src="${devicePinUrl}" alt="" style="width:36px;height:36px;opacity:0.55">`,
        offset: [-18, -36],
        bubble: true,
      }),
    )
    if (props.fenceFrom.radius != null) {
      nextOverlays.push(
        new amap.value.Circle({
          center: pointValue(props.fenceFrom),
          radius: props.fenceFrom.radius,
          strokeColor: '#6b6b6c',
          strokeWeight: 2,
          fillColor: '#000000',
          fillOpacity: 0.08,
          bubble: props.picker,
        }),
      )
    }
  }
  if (props.fence) {
    const fenceCircle = new amap.value.Circle({
      center: pointValue(props.fence),
      radius: props.fence.radius,
      strokeColor: '#00FF00',
      strokeWeight: 2,
      fillColor: '#000000',
      fillOpacity: 0.08,
      bubble: props.picker,
    })
    nextOverlays.push(fenceCircle)
    if (!props.picker) onOverlayTap(fenceCircle, () => emit('fence-click'))
    if (props.picker) {
      nextOverlays.push(
        new amap.value.Marker({
          position: pointValue(props.fence),
          title: t('device.fenceCenter'),
          content: `<img src="${devicePinUrl}" alt="" style="width:53px;height:53px">`,
          offset: [-26.5, -51],
          bubble: true,
        }),
      )
    }
    fenceCircleForFit = fenceCircle
  }
  if (props.points) {
    const selected = props.selectedPointIndex ?? null
    for (let index = 0; index < props.points.length; index++) {
      const point = props.points[index]!
      const pin = new amap.value.Marker({
        position: pointValue(point),
        title: point.time,
        content: `<img src="${devicePinUrl}" alt="" style="width:36px;height:36px">`,
        offset: [-18, -36],
        zIndex: index === selected ? 120 : 110,
      })
      onOverlayTap(pin, () => emit('select-point', index))
      sharedPointOverlays.push(pin)
      nextOverlays.push(pin)
    }
    lastSelectedPointIndex = selected
  }
  if (props.track && props.track.length > 1) {
    trackPolyline = new amap.value.Polyline({
      path: props.track.map(pointValue),
      strokeColor: '#FF0000',
      strokeWeight: 5,
      strokeOpacity: 0.95,
      lineJoin: 'round',
      lineCap: 'round',
    })
    nextOverlays.push(trackPolyline)
  }
  if (props.track && props.track.length > 0) {
    if (amap.value.Browser.isWebGL) {
      trackMarks = new amap.value.MassMarks(
        props.track.map((point, index) => ({
          lnglat: pointValue(point),
          style: 0,
          index,
        })),
        {
          zIndex: 110,
          style: {
            url: TRACK_DOT_URL,
            size: new amap.value.Size(16, 16),
            anchor: new amap.value.Pixel(8, 8),
            zIndex: 110,
          },
        },
      )
      trackMarks.on('click', (event) => {
        suppressGhostMouseClick(event)
        const index = event?.data?.index
        if (index !== undefined) emit('select-track-point', index)
      })
      trackMarks.setMap(map.value)
    } else {
      for (let index = 0; index < props.track.length; index++) {
        const point = props.track[index]!
        const marker = new amap.value.Marker({
          position: pointValue(point),
          title: point.time,
          content: `<img src="${TRACK_DOT_URL}" alt="" style="width:16px;height:16px">`,
          offset: [-8, -8],
          zIndex: 110,
        })
        onOverlayTap(marker, () => emit('select-track-point', index))
        nextOverlays.push(marker)
      }
    }

    const selected = props.selectedTrackIndex ?? null
    const selectedPoint = selected == null ? undefined : props.track[selected]
    if (selected != null && selectedPoint) {
      selectedTrackMarker = new amap.value.Marker({
        position: pointValue(selectedPoint),
        title: selectedPoint.time,
        content: selectedTrackMarkerContent(selected),
        offset: [-18, -18],
        zIndex: 120,
      })
      onOverlayTap(selectedTrackMarker, () => emit('select-track-point', selected))
      selectedTrackMarkerIndex = selected
      nextOverlays.push(selectedTrackMarker)
    }
  }

  overlays.value = nextOverlays
  if (nextOverlays.length > 0) map.value.add(nextOverlays)
  syncMeMarker(props.me)
  updateAnchorPosition()

  if (!props.picker) {
    if (props.focus) return
    if (viewerFitSignature() === fittedSignature) return
    meFitIncluded = meIsNear(props.me)
    meFitPending = !meFitIncluded
    fittedSignature = viewerFitSignature()
    fitViewer(meFitIncluded)
    return
  }
  if (!props.fence || !fenceCircleForFit) return
  const fitted = lastFitted
  if (fitted && fitted.radius === props.fence.radius) return
  lastFitted = {
    lng: props.fence.lng,
    lat: props.fence.lat,
    radius: props.fence.radius,
  }
  map.value.setFitView([fenceCircleForFit], fitted != null, EDITOR_FIT_AVOID)
}

onMounted(async () => {
  try {
    amap.value = await loadAMap()
    if (!container.value || !amap.value) return
    map.value = new amap.value.Map(container.value, {
      center: pointValue(props.center),
      zoom: 14,
      viewMode: '2D',
      resizeEnable: true,
      mapStyle: 'amap://styles/whitesmoke',
    })
    if (props.picker) map.value.addControl(new amap.value.Scale())
    if (props.picker) {
      map.value.on('click', (event) => {
        suppressGhostMouseClick(event)
        emit('pick', { lng: event.lnglat.lng, lat: event.lnglat.lat })
      })
      map.value.on('mapmove', updateAnchorPosition)
      map.value.on('zoomchange', updateAnchorPosition)
    } else {
      map.value.on('click', (event) => {
        suppressGhostMouseClick(event)
        emit('map-interaction')
      })
      map.value.on('dragstart', () => emit('map-interaction'))
    }
    drawOverlays()
    if (props.focus) focusOn(props.focus)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason)
  }
})

function focusOn(points: AMapPoint | AMapPoint[]): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  const list = Array.isArray(points) ? points : [points]
  const first = list[0]
  if (!first) return

  const [west, south, east, north] = boundsOf(list)
  const { top, bottom } = props.focusInsets

  if (west === east && south === north) {
    const zoom = Math.max(mapValue.getZoom(), FOCUS_ZOOM)
    const pixel = mapValue.lngLatToContainer(pointValue(first))
    const shift = ((bottom - top) / 2) * 2 ** (mapValue.getZoom() - zoom)
    const target = mapValue.containerToLngLat(
      new amapValue.Pixel(pixel.getX(), pixel.getY() + shift),
    )
    mapValue.setZoomAndCenter(zoom, [target.lng, target.lat])
    return
  }

  mapValue.setBounds(new amapValue.Bounds([west, south], [east, north]), false, [
    top + FOCUS_MARGIN,
    bottom + FOCUS_MARGIN,
    ...FOCUS_FIT_SIDES,
  ])
}

function centerOnMe(): void {
  if (map.value && props.me) map.value.setCenter(pointValue(props.me))
}

function zoomIn(): void {
  map.value?.zoomIn()
}

function zoomOut(): void {
  map.value?.zoomOut()
}

watch(
  () => [props.center, props.fence, props.fenceFrom, props.track, props.points],
  () => drawOverlays(),
  { deep: true },
)

watch(
  () => [props.marker, props.markerAvatar, props.markerName],
  () => {
    if ((deviceMarker == null) !== (props.marker == null)) drawOverlays()
    else syncDeviceMarker()
  },
  { deep: true },
)

watch(
  () => props.anchor,
  () => updateAnchorPosition(),
)

watch(
  () => props.me,
  (me) => syncMeMarker(me),
)

watch(
  () => props.fitNonce,
  () => {
    if (!map.value || !props.picker || !fenceCircleForFit) return
    map.value.setFitView([fenceCircleForFit], false, EDITOR_FIT_AVOID)
  },
)

function syncSelectedTrackMarker(next: number | null): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  if (next != null && next === selectedTrackMarkerIndex) return
  if (selectedTrackMarker) {
    mapValue.remove([selectedTrackMarker])
    overlays.value = overlays.value.filter((overlay) => overlay !== selectedTrackMarker)
    selectedTrackMarker = null
    selectedTrackMarkerIndex = null
  }
  const point = next == null ? undefined : props.track?.[next]
  if (next == null || !point) return
  selectedTrackMarker = new amapValue.Marker({
    position: pointValue(point),
    title: point.time,
    content: selectedTrackMarkerContent(next),
    offset: [-18, -18],
    zIndex: 120,
  })
  onOverlayTap(selectedTrackMarker, () => emit('select-track-point', next))
  selectedTrackMarkerIndex = next
  mapValue.add([selectedTrackMarker])
  overlays.value = [...overlays.value, selectedTrackMarker]
}

watch(
  () => props.selectedTrackIndex,
  (next) => syncSelectedTrackMarker(next ?? null),
)

watch(
  () => props.selectedPointIndex,
  (next) => {
    const previous = lastSelectedPointIndex
    lastSelectedPointIndex = next ?? null
    if (previous != null) sharedPointOverlays[previous]?.setOptions({ zIndex: 110 })
    if (next != null) sharedPointOverlays[next]?.setOptions({ zIndex: 120 })
  },
)

watch(
  () => props.focus,
  (focus) => {
    if (focus) focusOn(focus)
  },
)

let teardownCanvases: HTMLCanvasElement[] = []

onBeforeUnmount(() => {
  teardownCanvases = container.value ? [...container.value.querySelectorAll('canvas')] : []
})

onUnmounted(() => {
  removeOverlays()
  if (meMarker && map.value) {
    map.value.remove([meMarker])
    meMarker = null
  }
  if (deviceMarker && map.value) {
    map.value.remove([deviceMarker])
    deviceMarker = null
  }
  map.value?.destroy()
  map.value = null
  for (const canvas of teardownCanvases) {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  teardownCanvases = []
})
</script>

<template>
  <div class="relative z-0 h-full w-full overflow-hidden bg-surface-muted">
    <div ref="container" class="h-full w-full" />

    <div v-if="anchor && anchorStyle" class="absolute z-120" :style="anchorStyle">
      <slot name="anchor-popup" />
    </div>

    <img
      :src="compassUrl"
      alt=""
      aria-hidden="true"
      class="left-4 top-4 h-10 w-10 absolute drop-shadow"
    />
    <button
      type="button"
      class="bottom-20 left-4 h-12 w-12 absolute flex items-center justify-center rounded-xl bg-surface-elevated shadow-lg"
      :aria-label="t('device.myLocation')"
      @click="centerOnMe"
    >
      <img :src="myLocationUrl" alt="" class="h-6 w-6" />
    </button>
    <div
      class="right-4 absolute flex flex-col space-y-1.5"
      :class="picker ? 'bottom-4' : 'bottom-16'"
    >
      <button
        type="button"
        class="h-11 w-11 flex items-center justify-center rounded-lg border border-fill bg-surface-elevated text-header text-text-primary shadow-sm"
        aria-label="+"
        @click="zoomIn"
      >
        <span class="i-ph-plus-bold text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="h-11 w-11 flex items-center justify-center rounded-lg border border-fill bg-surface-elevated text-header text-text-primary shadow-sm"
        aria-label="-"
        @click="zoomOut"
      >
        <span class="i-ph-minus-bold text-xl" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="error"
      class="absolute inset-0 flex items-center justify-center bg-surface-muted/90 p-8 text-center text-body text-text-secondary"
    >
      {{ t('device.mapUnavailable') }}
    </div>
  </div>
</template>
