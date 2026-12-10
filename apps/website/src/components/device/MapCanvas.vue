<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useAMap,
  type AMapApi,
  type AMapCircle,
  type AMapClickEvent,
  type AMapMap,
  type AMapMarker,
  type AMapOverlay,
  type AMapPoint,
} from '~/composables/useAMap'
import ringUrl from '~/assets/map/icon_user_share_location_circle.png'
import devicePinUrl from '~/assets/map/ic_location_marker.png'
import compassUrl from '~/assets/map/ic_compass.png'
import myLocationUrl from '~/assets/map/ic_my_location.png'
import type { DeviceFence } from '~/utils/device-api'
import { boundsOf, distanceMeters } from '~/utils/coords'
import { NEAR_ME_RADIUS_METERS } from '~/utils/map-subjects'
import type { TrackMapPoint } from '~/utils/track'

const props = withDefaults(
  defineProps<{
    center: AMapPoint
    marker?: AMapPoint | null
    /** The device's avatar, drawn inside the location pin's white window. */
    markerAvatar?: string | null
    /** The device's nick; its initial stands in when there is no avatar. */
    markerName?: string
    /** The viewer's own position (bridge GPS), drawn as the my-location dot. */
    me?: AMapPoint | null
    fence?: DeviceFence | null
    /** The confirmed centre a pending pick would replace; drawn dimmed. */
    fenceFrom?: AMapPoint | null
    /** The pending centre the anchor popup points at. */
    anchor?: AMapPoint | null
    /** Bumped when a pick is confirmed; the editor animates a refit. */
    fitNonce?: number
    track?: TrackMapPoint[]
    /** The point whose detail card is open; only its marker switches to primary. */
    selectedTrackIndex?: number | null
    /** App shared points drawn as red pins; never joined by a track line. */
    points?: TrackMapPoint[]
    /** The shared point whose panel is open; its pin rises above the rest. */
    selectedPointIndex?: number | null
    /**
     * Replace with a new point, or a new array of points, to bring them into view.
     * One point lands mid-way between what covers the map's top and bottom; several
     * are fitted into that band at the zoom they need.
     */
    focus?: AMapPoint | AMapPoint[] | null
    /**
     * What covers the map when a focus lands, in CSS pixels: the page's top band
     * (a status pill) and bottom band (the point panel plus its gap). A single
     * point lands between them; a fitted set of points stays inside.
     */
    focusInsets?: { top: number; bottom: number }
    /** Let the map report taps, for picking a fence centre. */
    picker?: boolean
  }>(),
  {
    // A bare consumer's single-point focus keeps clear of a nominal panel; the
    // pages that open the point panel pass their rendered panel's height instead.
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
let trackMarkerOverlays: AMapMarker[] = []
let sharedPointOverlays: AMapMarker[] = []
/** The viewer's dot. Deliberately outside `overlays` so drawOverlays
 * rebuilds leave it alive; fixes move it via setPosition instead. */
let meMarker: AMapMarker | null = null
let lastSelectedIndex: number | null = null
let lastSelectedPointIndex: number | null = null
const error = shallowRef<string | null>(null)
let fenceCircleForFit: AMapOverlay | null = null
let deviceMarkerForFit: AMapMarker | null = null
/**
 * The entry camera's gate. It covers the fence id, every point group, and
 * whether me was included; the me coordinates never enter it, so a moving fix
 * cannot refit.
 */
let fittedSignature: string | null = null
/** A fix that arrives after an entry fit without me may refit exactly once. */
let meFitPending = false
/** Whether the last entry fit included me; fixes never change it. */
let meFitIncluded = false
/**
 * Fit padding in AMap's avoid order [top, bottom, left, right], which is not
 * CSS's [top, right, bottom, left]; setFitView silently misreads CSS order,
 * which once put the editor's fence under its bottom sheet. Viewer values
 * clear the status pill at the top and the fence warning / locate-me controls
 * at the bottom.
 */
const VIEWER_FIT_AVOID = [80, 120, 80, 80]
/**
 * A pin is 36px wide and anchored at its tip, so it reaches 18px past the fitted
 * point; the extra 24px keep it clear of the 56px rail.
 */
const SHARED_FIT_AVOID = [80, 120, 80, 104]
/** Street-level zoom a single focused point reaches when the map is further out. */
const FOCUS_ZOOM = 16
/** Breathing room between a fitted focus and the page's insets, in CSS pixels. */
const FOCUS_MARGIN = 16
/** Side clearance for a fitted focus, [left, right]; the right clears the tool rail. */
const FOCUS_FIT_SIDES = [80, 104]
/** Editor fit padding [top, bottom, left, right]; clears the fence editor's
 * radius strip overlaying the map top. */
const EDITOR_FIT_AVOID: [number, number, number, number] = [80, 40, 40, 40]
/** The radius strip covers the map top; a pick centres the point in the band
 * below it so the pin and its card stay clear of the strip. */
const EDITOR_PICK_PAN = 32
/** Picks, cancels, and the confirm refit slide instead of jumping. */
const EDITOR_CAMERA_DURATION = 450
/** The fence geometry the editor camera last framed; plain state like
 * fenceCircleForFit. Save and delete leave via goBack and unmount the page,
 * so it dies with the component. A refactor that keeps the map mounted
 * across saves must reset it, or the gate would skip the next entry's fit. */
let lastFitted: { lng: number; lat: number; radius: number } | null = null

/** The anchor marker's container pixel and the side its card sits on. */
const anchorPosition = shallowRef<{
  left: number
  top: number
  side: 'left' | 'right'
} | null>(null)

function pointValue(point: AMapPoint): [number, number] {
  return [point.lng, point.lat]
}

/**
 * AMap 2.0 skips `touchstart.preventDefault()` on custom-content markers
 * (`markerContent`), so a touch that moves the marker away still gets a
 * compatibility mousedown/mouseup at the old point. On the map that replays a
 * tap, and a viewer tap collapses the drawer the marker tap just opened.
 * Canceling the touchend drops the ghost click; a real mouse click is untouched.
 */
function suppressGhostMouseClick(event?: AMapClickEvent): void {
  const origin = event?.originEvent
  if (origin?.type === 'touchend' && origin.cancelable) origin.preventDefault()
}

/** Binds an overlay's tap and drops the ghost click a touch leaves behind. */
function onOverlayTap(overlay: AMapMarker | AMapCircle, handler: () => void): void {
  overlay.on('click', (event) => {
    suppressGhostMouseClick(event)
    handler()
  })
}

/** Projection only answers after the map exists; recompute on every camera move. */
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
  const fitsRight = x + 36 + 120 <= width
  // The wrapper is centred on `top` (`translateY(-50%)`), so both bounds are
  // padded by half the 100px card: keep it below the 64px radius strip and
  // inside the map.
  const cardHalfHeight = 50
  anchorPosition.value = {
    left: fitsRight ? x + 36 : x - 36,
    top: Math.min(Math.max(y - 28, 64 + 8 + cardHalfHeight), height - 8 - cardHalfHeight),
    side: fitsRight ? 'right' : 'left',
  }
}

const anchorStyle = computed(() => {
  const position = anchorPosition.value
  if (!position) return undefined
  return {
    left: `${position.left}px`,
    top: `${position.top}px`,
    transform: position.side === 'left' ? 'translate(-100%, -50%)' : 'translateY(-50%)',
  }
})

/** Native renders the position marker as its MapUserAvatar view: a 63dp
 * frame centred on the anchor, holding a white ring (40.5dp) and a 36dp round
 * avatar. Its blue bearing droplet shows only while the fix has speed (native
 * hides it at speed 0), and the track point carries no speed, so the marker
 * is the ring and avatar alone. */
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

/** Inline styles only: AMap injects this DOM outside Vue's scoped-style scope. */
function markerContent(index: number, selected: boolean): string {
  const dot = selected
    ? 'width:20px;height:20px;background:var(--color-primary);box-shadow:0 0 0 3px #fff'
    : 'width:12px;height:12px;background:#fff;box-shadow:0 0 0 2px var(--color-text-secondary)'
  return (
    `<div data-track-index="${index}" style="width:36px;height:36px;display:flex;align-items:center;justify-content:center">` +
    `<span style="display:block;border-radius:50%;${dot}"></span>` +
    `</div>`
  )
}

/** Owns the viewer's dot: creates it on the first fix, repositions it on
 * every later one, and removes it when the fix goes away. Never calls
 * drawOverlays: a GPS poll must not rebuild the fence/track overlays or
 * re-run the camera gates. */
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
      // Native shows the viewer through AMap's built-in my-location blue dot;
      // the web stand-in is the same small dot with a white ring.
      content:
        '<div style="width:14px;height:14px;border-radius:50%;background:#2f7bf6;border:3px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.4)"></div>',
      offset: [-10, -10],
      // The editor picks the centre anywhere, so the viewer dot must not swallow
      // map clicks; the viewer route taps the dot to open its coordinate.
      bubble: props.picker,
    })
    if (!props.picker) onOverlayTap(meMarker, () => emit('me-marker-click'))
    mapValue.add([meMarker])
  } else {
    meMarker.setPosition(pointValue(me))
  }
  maybeRefitForMe()
}

function removeOverlays(): void {
  if (map.value && overlays.value.length > 0) map.value.remove(overlays.value)
  overlays.value = []
  trackMarkerOverlays = []
  sharedPointOverlays = []
}

/** Every other coordinate the entry camera frames; the fence counts as its centre. */
function otherPoints(): AMapPoint[] {
  const points: AMapPoint[] = []
  if (props.fence) points.push({ lng: props.fence.lng, lat: props.fence.lat })
  if (props.marker) points.push(props.marker)
  if (props.points) points.push(...props.points)
  if (props.track) points.push(...props.track)
  return points
}

/** The phone's fix joins the entry camera only when it sits near another coordinate. */
function meIsNear(me: AMapPoint | null | undefined): boolean {
  if (!me) return false
  const others = otherPoints()
  return (
    others.length > 0 &&
    Math.min(...others.map((point) => distanceMeters(me, point))) <= NEAR_ME_RADIUS_METERS
  )
}

/**
 * The entry camera's gate; it reads `meFitIncluded` and the device marker's
 * presence, never a fix position.
 */
function viewerFitSignature(): string {
  return [
    props.fence?.id ?? '',
    (props.points ?? []).map(pointValue).join(';'),
    // The first appearance still fits the entry camera; later live movement
    // must not refit and fight the user.
    props.marker ? 'device' : '',
    (props.track ?? []).map(pointValue).join(';'),
    meFitIncluded ? 'me' : '',
  ].join('|')
}

function viewerFitTargets(includeMe: boolean): AMapOverlay[] {
  const targets: AMapOverlay[] = []
  if (fenceCircleForFit) targets.push(fenceCircleForFit)
  if (deviceMarkerForFit) targets.push(deviceMarkerForFit)
  targets.push(...sharedPointOverlays, ...trackMarkerOverlays)
  if (includeMe && meMarker) targets.push(meMarker)
  return targets
}

/** Fits the viewer's fence, device, shared and track points, and me when asked. */
function fitViewer(includeMe: boolean): void {
  const mapValue = map.value
  if (!mapValue) return
  const targets = viewerFitTargets(includeMe)
  if (targets.length === 0) return
  const hasPin =
    deviceMarkerForFit != null ||
    sharedPointOverlays.length > 0 ||
    trackMarkerOverlays.length > 0 ||
    (includeMe && meMarker != null)
  mapValue.setFitView(targets, false, hasPin ? SHARED_FIT_AVOID : VIEWER_FIT_AVOID)
}

/** A later fix may refit the entry camera once, when me turns out to be near. */
function maybeRefitForMe(): void {
  if (!meFitPending || !meIsNear(props.me)) return
  meFitPending = false
  meFitIncluded = true
  fittedSignature = viewerFitSignature()
  fitViewer(true)
}

/** The centre the camera was last pointed at. A later draw whose centre has
 * not changed must not re-setCenter: the jump cancels an in-flight entry
 * fit's avoid shift and re-frames the fence. */
let centeredPoint: AMapPoint | null = null

function drawOverlays(): void {
  if (!map.value || !amap.value) return
  removeOverlays()
  const center = props.center
  if (!centeredPoint || centeredPoint.lng !== center.lng || centeredPoint.lat !== center.lat) {
    centeredPoint = { lng: center.lng, lat: center.lat }
    if (props.picker && lastFitted) {
      // Aim the camera so the point lands in the band below the radius strip,
      // then let AMap animate the whole move in one pass.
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
  if (props.marker) {
    const marker = new amap.value.Marker({
      position: pointValue(props.marker),
      title: t('device.deviceLocation'),
      content: deviceMarkerContent(),
      // Native anchors the marker view at its centre (anchor 0.5, 0.5).
      offset: [-31.5, -31.5],
    })
    onOverlayTap(marker, () => emit('device-marker-click'))
    deviceMarkerForFit = marker
    nextOverlays.push(marker)
  }
  // A pending pick keeps the confirmed centre in view: dimmed pin plus a
  // dashed line to the preview circle.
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
        // The editor promises a pick anywhere; a pin must not be a dead spot.
        bubble: true,
      }),
    )
  }
  // Native paints the fence pure green over an 8% black fill and draws no
  // centre marker on the viewer page, just the disc.
  if (props.fence) {
    const fenceCircle = new amap.value.Circle({
      center: pointValue(props.fence),
      radius: props.fence.radius,
      strokeColor: '#00FF00',
      // Native's 5 physical px ≈ 2 css px on a 2.75x phone screen.
      strokeWeight: 2,
      fillColor: '#000000',
      fillOpacity: 0.08,
      // The editor picks the centre anywhere on the map; without bubble the
      // circle swallows clicks inside the disc. The viewer owns the circle's
      // tap, which opens the fence coordinate.
      bubble: props.picker,
    })
    nextOverlays.push(fenceCircle)
    if (!props.picker) onOverlayTap(fenceCircle, () => emit('fence-click'))
    // Only the editor carries a centre marker: native's fence editor pins
    // the centre with the red location pin. The needle tip anchors the point
    // (the pin is 53px, tip 2px above its bottom edge) so the needle touches
    // the picked spot instead of floating over it.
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
    nextOverlays.push(
      new amap.value.Polyline({
        path: props.track.map(pointValue),
        // The track page paints the track line red; native drew it green like the fence.
        strokeColor: '#FF0000',
        strokeWeight: 5,
        strokeOpacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
      }),
    )
  }
  if (props.track) {
    const selected = props.selectedTrackIndex ?? null
    for (let index = 0; index < props.track.length; index++) {
      const point = props.track[index]!
      const isSelected = index === selected
      const trackMarker = new amap.value.Marker({
        position: pointValue(point),
        title: point.time,
        content: markerContent(index, isSelected),
        offset: [-18, -18],
        zIndex: isSelected ? 120 : 110,
      })
      onOverlayTap(trackMarker, () => emit('select-track-point', index))
      trackMarkerOverlays.push(trackMarker)
      nextOverlays.push(trackMarker)
    }
    lastSelectedIndex = selected
  }

  overlays.value = nextOverlays
  if (nextOverlays.length > 0) map.value.add(nextOverlays)
  // Also runs on first mount, before the me watcher ever fires, so a fix that
  // predates the map still gets its dot.
  syncMeMarker(props.me)
  updateAnchorPosition()

  // The viewer camera fits the fence, the device marker, the shared and track
  // points, and me when near, once per entry set. The gate reads the point
  // groups and a one-way me flag, so a moving fix never refits by itself. The
  // editor keeps its geometry gate.
  if (!props.picker) {
    if (viewerFitSignature() === fittedSignature) return
    meFitIncluded = meIsNear(props.me)
    meFitPending = !meFitIncluded
    fittedSignature = viewerFitSignature()
    fitViewer(meFitIncluded)
    return
  }
  if (!props.fence || !fenceCircleForFit) return
  // Name is outside the gate: typing it must not move the camera. A
  // centre-only change does not refit either: the setCenter follow above
  // already moves the camera, so the user's manual zoom survives precise
  // placement. A radius change snaps so a slider drag cannot queue
  // overlapping setFitView animations.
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
      // Native ships a desaturated light map style; whitesmoke is the
      // closest built-in AMap style (grey renders dark).
      mapStyle: 'amap://styles/whitesmoke',
    })
    // The viewer's sheet owns the map bottom and hides the scale bar; the fence
    // editor reads it as its zoom evidence.
    if (props.picker) map.value.addControl(new amap.value.Scale())
    if (props.picker) {
      map.value.on('click', (event) => {
        suppressGhostMouseClick(event)
        emit('pick', { lng: event.lnglat.lng, lat: event.lnglat.lat })
      })
      map.value.on('mapmove', updateAnchorPosition)
      map.value.on('zoomchange', updateAnchorPosition)
    } else {
      // The pages collapse their sheet when the map itself is tapped or dragged;
      // opening one from a marker never reaches here.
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

/**
 * Brings `points` into view. One point lands mid-way through the band
 * `focusInsets` leaves, at `FOCUS_ZOOM` unless the map is already closer;
 * several are fitted into that band and AMap picks the zoom.
 */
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
    // The lift is a target-zoom distance; the map may be further out right now.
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
  () => [
    props.center,
    props.marker,
    props.markerAvatar,
    props.markerName,
    props.fence,
    props.fenceFrom,
    props.track,
    props.points,
  ],
  () => drawOverlays(),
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

watch(
  () => props.selectedTrackIndex,
  (next) => {
    const previous = lastSelectedIndex
    lastSelectedIndex = next ?? null
    if (previous != null) {
      trackMarkerOverlays[previous]?.setContent(markerContent(previous, false))
      trackMarkerOverlays[previous]?.setOptions({ zIndex: 110 })
    }
    if (next != null) {
      trackMarkerOverlays[next]?.setContent(markerContent(next, true))
      trackMarkerOverlays[next]?.setOptions({ zIndex: 120 })
    }
  },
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

onUnmounted(() => {
  removeOverlays()
  if (meMarker && map.value) {
    map.value.remove([meMarker])
    meMarker = null
  }
  map.value?.destroy()
  map.value = null
})
</script>

<template>
  <!-- The map root owns a stacking context: AMap injects its logo and
       copyright at z-index 160, which would otherwise paint over the pages'
       z-20 sheets. -->
  <div class="relative z-0 h-full w-full overflow-hidden bg-surface-muted">
    <div ref="container" class="h-full w-full" />

    <div v-if="anchor && anchorStyle" class="absolute z-20" :style="anchorStyle">
      <slot name="anchor-popup" />
    </div>

    <!-- Native map chrome: compass top-left, locate-me bottom-left above the
         scale, zoom bottom-right. The page's own buttons stack over these. -->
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
