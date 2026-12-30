<script setup lang="ts">
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { useI18n } from 'vue-i18n'
import { FENCE_EDITOR_KEY } from '~/composables/useFenceEditor'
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
  type AMapPolyline,
} from '~/composables/useAMap'
import ringUrl from '~/assets/map/icon_user_share_location_circle.png'
import devicePinUrl from '~/assets/map/ic_location_marker.png'
import type { DeviceFence } from '~/api/device'
import { MAX_NAME_LENGTH } from '~/utils/field-schema'
import { boundsOf, circleBounds, distanceMeters } from '~/utils/geo/coords'
import type { MapFocus } from '~/utils/geo/map-focus'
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
    track?: TrackMapPoint[]
    selectedTrackIndex?: number | null
    points?: TrackMapPoint[]
    selectedPointIndex?: number | null
    focus?: MapFocus | null
    editing?: boolean
    bottomInset?: number
  }>(),
  {
    bottomInset: 0,
  },
)

const emit = defineEmits<{
  pick: [point: AMapPoint]
  'select-track-point': [index: number]
  'select-point': [index: number]
  'device-marker-click': []
  'me-marker-click': []
  'fence-click': []
  'old-fence-click': []
  'my-location-click': []
  'map-interaction': []
}>()

interface StyledMap extends AMapMap {
  setMapStyle?(style: string): void
}

const MAP_STYLE_LIGHT = 'amap://styles/whitesmoke'
const MAP_STYLE_DARK = 'amap://styles/dark'

const { t } = useI18n({ useScope: 'global' })
const { loadAMap } = useAMap()
const container = useTemplateRef<HTMLDivElement>('container')
const map = shallowRef<StyledMap | null>(null)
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
let radiusLine: AMapPolyline | null = null
let radiusHandle: AMapMarker | null = null
let radiusHandleRoot: HTMLElement | null = null
let radiusLabel: AMapMarker | null = null
let radiusLabelRoot: HTMLElement | null = null
let oldRadiusLine: AMapPolyline | null = null
let oldRadiusLabelRoot: HTMLElement | null = null
let radiusOverlaysHidden = false
let radiusOverlaysSeed: { lng: number; lat: number; name: string } | null = null
let radiusDrag = false
let fenceCircleOverlay: AMapCircle | null = null
let fenceCenterMarker: AMapMarker | null = null
let nameChipRoot: HTMLElement | null = null
let nameInput: HTMLInputElement | null = null
let nameInputOpen = false
const error = shallowRef<string | null>(null)
let fenceCircleForFit: AMapOverlay | null = null
let deviceMarkerForFit: AMapMarker | null = null
let fittedSignature: string | null = null
let meFitPending = false
let meFitIncluded = false
const VIEWER_FIT_AVOID = [80, 120, 80, 80]
const SHARED_FIT_AVOID = [80, 120, 80, 104]
const FOCUS_ZOOM = 16
const FIT_AVOID_TOP = 40
const FIT_AVOID_SIDES = 40
const FIT_AVOID_MARGIN = 12
let appliedMapStyle: string | null = null
let themeObserver: MutationObserver | null = null
let pendingFlowMarkers: AMapMarker[] = []
let pendingFlowOverlays: AMapOverlay[] = []
let pendingFlowFrame: number | null = null
let pendingFlowFrom: AMapPoint | null = null
let pendingFlowTo: AMapPoint | null = null
let pendingFlowStartedAt = 0

const CONNECTOR_GRAY = '#6b6b6c'
const CONNECTOR_WHITE = '#ffffff'
const PRIMARY_FALLBACK = '#54b893'
const SCHEME_STORAGE_KEY = 'fence-map-scheme'
const LEGACY_STYLE_STORAGE_KEY = 'fence-conn-style'

type ConnectorStyle = 'flow-chevrons' | 'roll-arrows' | 'texture-arrows' | 'static-dash'

interface SchemeConnector {
  style: ConnectorStyle
  underlay?: string
  dir?: string
  chevron?: string
  weight?: number
}

interface RadiusLineParams {
  weight: number
  color: string
  dash: [number, number] | null
  opacity: number
}

interface LabelPillParams {
  bg: string
  color: string
  shadow: string
  border?: string
  halo: boolean
}

interface FenceScheme {
  id: string
  label: string
  connector: SchemeConnector
  radiusLine: RadiusLineParams
  labelPill: LabelPillParams
}

type SchemeStyle = Pick<FenceScheme, 'radiusLine' | 'labelPill'>

const MUTED_PILL: LabelPillParams = {
  bg: 'var(--color-surface-muted)',
  color: 'var(--color-text-secondary)',
  shadow: '0 1px 3px rgba(0,0,0,.15)',
  halo: false,
}

const NEUTRAL_SCALE: SchemeStyle = {
  radiusLine: { weight: 2, color: CONNECTOR_GRAY, dash: [6, 6], opacity: 1 },
  labelPill: MUTED_PILL,
}

const SCHEMES: FenceScheme[] = [
  {
    id: 'nav-gray',
    label: '灰白导航',
    connector: { style: 'texture-arrows', underlay: CONNECTOR_GRAY, dir: CONNECTOR_WHITE },
    radiusLine: { weight: 2, color: CONNECTOR_GRAY, dash: [6, 6], opacity: 1 },
    labelPill: MUTED_PILL,
  },
  {
    id: 'flow',
    label: '流动箭头',
    connector: { style: 'flow-chevrons', chevron: CONNECTOR_GRAY },
    radiusLine: { weight: 2, color: CONNECTOR_GRAY, dash: [6, 6], opacity: 1 },
    labelPill: MUTED_PILL,
  },
  {
    id: 'primary',
    label: '高亮主色',
    connector: { style: 'roll-arrows', underlay: 'var(--color-primary)', chevron: CONNECTOR_WHITE },
    radiusLine: { weight: 3, color: 'var(--color-primary)', dash: null, opacity: 1 },
    labelPill: {
      bg: 'var(--color-primary)',
      color: '#ffffff',
      shadow: '0 1px 3px rgba(0,0,0,.15)',
      halo: false,
    },
  },
  {
    id: 'minimal',
    label: '极简细线',
    connector: { style: 'static-dash', weight: 1.5 },
    radiusLine: { weight: 1.5, color: '#4d4d4f', dash: [6, 6], opacity: 1 },
    labelPill: { bg: 'transparent', color: 'var(--color-text-secondary)', shadow: '', halo: true },
  },
  {
    id: 'dark-float',
    label: '深底浮层',
    connector: { style: 'roll-arrows', underlay: '#2b2f33', chevron: CONNECTOR_WHITE },
    radiusLine: { weight: 2, color: CONNECTOR_WHITE, dash: null, opacity: 1 },
    labelPill: {
      bg: '#1e1e1e',
      color: '#ffffff',
      shadow: '0 1px 3px rgba(0,0,0,.15)',
      border: '1px solid rgba(255,255,255,.12)',
      halo: false,
    },
  },
]

const DEFAULT_SCHEME: FenceScheme = SCHEMES[0]!

const LEGACY_STYLE_SCHEMES = [
  { style: 'texture-arrows', scheme: 'nav-gray' },
  { style: 'flow-chevrons', scheme: 'flow' },
  { style: 'static-dash', scheme: 'minimal' },
  { style: 'roll-arrows', scheme: 'flow' },
] as const

function findScheme(id: string | null | undefined): FenceScheme {
  return SCHEMES.find((item) => item.id === id) ?? DEFAULT_SCHEME
}

function readScheme(): FenceScheme {
  try {
    const stored = window.localStorage.getItem(SCHEME_STORAGE_KEY)
    if (stored != null) return findScheme(stored)
    const legacy = window.localStorage.getItem(LEGACY_STYLE_STORAGE_KEY)
    const mapped =
      legacy == null ? undefined : LEGACY_STYLE_SCHEMES.find((item) => item.style === legacy)
    if (mapped == null) return DEFAULT_SCHEME
    window.localStorage.setItem(SCHEME_STORAGE_KEY, mapped.scheme)
    window.localStorage.removeItem(LEGACY_STYLE_STORAGE_KEY)
    return findScheme(mapped.scheme)
  } catch {
    return DEFAULT_SCHEME
  }
}

function persistScheme(next: FenceScheme): void {
  try {
    window.localStorage.setItem(SCHEME_STORAGE_KEY, next.id)
  } catch {
    return
  }
}

function resolveVarColor(color: string): string {
  if (!color.startsWith('var(')) return color
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(color.slice(4, -1).trim())
    .trim()
  return value || PRIMARY_FALLBACK
}

const editorMode = computed(() => props.editing)

const fenceEditor = inject(FENCE_EDITOR_KEY, null)

const scheme = shallowRef<FenceScheme>(readScheme())
const connectorSwitcher = useTemplateRef<HTMLDivElement>('connectorSwitcher')
const pendingFlowActive = computed(() => props.fence != null && props.fenceFrom != null)

function syncPickerSurface(): void {
  container.value?.classList.toggle('map-picker-surface', editorMode.value)
}

function currentMapStyle(): string {
  return document.documentElement.classList.contains('dark') ? MAP_STYLE_DARK : MAP_STYLE_LIGHT
}

function applyMapStyle(style: string): void {
  const mapValue = map.value
  if (!mapValue || style === appliedMapStyle || !mapValue.setMapStyle) return
  mapValue.setMapStyle(style)
  appliedMapStyle = style
}

function observeTheme(): void {
  if (themeObserver) return
  themeObserver = new MutationObserver(() => applyMapStyle(currentMapStyle()))
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })
}

function stopObservingTheme(): void {
  themeObserver?.disconnect()
  themeObserver = null
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false
}

const LONG_PRESS_MS = 550
const LONG_PRESS_SLOP_PX = 10
const TOUCH_MOUSE_GUARD_MS = 800

interface PressPoint {
  lng: number
  lat: number
  x: number
  y: number
}

const tapHint = shallowRef(false)
const tapHintTop = computed(() => `calc(50% - ${props.bottomInset / 2}px)`)
let press: PressPoint | null = null
let pressTimer: ReturnType<typeof setTimeout> | null = null
let pressPicked = false
let lastTouchAt = 0

function pointValue(point: AMapPoint): [number, number] {
  return [point.lng, point.lat]
}

function suppressGhostMouseClick(event?: AMapClickEvent): void {
  const origin = event?.originEvent
  if (origin?.type === 'touchend' && origin.cancelable) origin.preventDefault()
}

function clearPressTimer(): void {
  if (pressTimer == null) return
  clearTimeout(pressTimer)
  pressTimer = null
}

function cancelPress(): void {
  clearPressTimer()
  press = null
  hideTapHint()
}

function hideTapHint(): void {
  tapHint.value = false
}

function showTapHint(): void {
  tapHint.value = true
}

function pressPoint(clientX: number, clientY: number): PressPoint | null {
  const mapValue = map.value
  const mapContainer = container.value
  const amapValue = amap.value
  if (!mapValue || !mapContainer || !amapValue) return null
  const rect = mapContainer.getBoundingClientRect()
  const pixel = new amapValue.Pixel(clientX - rect.left, clientY - rect.top)
  const point = mapValue.containerToLngLat(pixel)
  return { lng: point.lng, lat: point.lat, x: clientX, y: clientY }
}

function startPress(clientX: number, clientY: number): void {
  clearPressTimer()
  pressPicked = false
  const point = pressPoint(clientX, clientY)
  if (!point) {
    press = null
    hideTapHint()
    return
  }
  press = point
  showTapHint()
  pressTimer = setTimeout(() => {
    pressTimer = null
    if (press !== point) return
    press = null
    hideTapHint()
    pressPicked = true
    emit('pick', { lng: point.lng, lat: point.lat })
  }, LONG_PRESS_MS)
}

function movePress(clientX: number, clientY: number): void {
  if (!press) return
  const dx = clientX - press.x
  const dy = clientY - press.y
  if (dx * dx + dy * dy > LONG_PRESS_SLOP_PX * LONG_PRESS_SLOP_PX) cancelPress()
}

function endPress(): void {
  clearPressTimer()
  press = null
  hideTapHint()
}

function markTouch(): void {
  lastTouchAt = Date.now()
}

function isTouchGhost(): boolean {
  return Date.now() - lastTouchAt < TOUCH_MOUSE_GUARD_MS
}

function onTouchStart(event: TouchEvent): void {
  markTouch()
  if (isRadiusHandleTarget(event) || isNameEditorTarget(event) || isSwitcherTarget(event)) {
    return
  }
  const touch = event.changedTouches[0] ?? event.touches[0]
  if (!touch || event.touches.length > 1) {
    cancelPress()
    return
  }
  startPress(touch.clientX, touch.clientY)
}

function onTouchMove(event: TouchEvent): void {
  markTouch()
  const touch = event.changedTouches[0] ?? event.touches[0]
  if (touch) movePress(touch.clientX, touch.clientY)
}

function onTouchEnd(): void {
  markTouch()
  endPress()
}

function onTouchCancel(): void {
  markTouch()
  cancelPress()
}

function onMouseDown(event: MouseEvent): void {
  if (isRadiusHandleTarget(event) || isNameEditorTarget(event) || isSwitcherTarget(event)) {
    return
  }
  if (isTouchGhost() || event.button !== 0) return
  startPress(event.clientX, event.clientY)
}

function onMouseMove(event: MouseEvent): void {
  if (isTouchGhost()) return
  movePress(event.clientX, event.clientY)
}

function onMouseUp(): void {
  if (isTouchGhost()) return
  endPress()
}

function onContextMenu(event: Event): void {
  event.preventDefault()
}

function bindPickerGestures(): void {
  const el = container.value
  if (!el) return
  window.addEventListener('touchstart', stopHandleCapture, true)
  window.addEventListener('mousedown', stopHandleCapture, true)
  el.addEventListener('touchstart', onTouchStart, true)
  el.addEventListener('touchmove', onTouchMove, true)
  el.addEventListener('touchend', onTouchEnd, true)
  el.addEventListener('touchcancel', onTouchCancel, true)
  el.addEventListener('mousedown', onMouseDown, true)
  el.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('mousemove', onMouseMove, true)
  window.addEventListener('mouseup', onMouseUp, true)
}

function unbindPickerGestures(): void {
  const el = container.value
  if (!el) return
  window.removeEventListener('touchstart', stopHandleCapture, true)
  window.removeEventListener('mousedown', stopHandleCapture, true)
  el.removeEventListener('touchstart', onTouchStart, true)
  el.removeEventListener('touchmove', onTouchMove, true)
  el.removeEventListener('touchend', onTouchEnd, true)
  el.removeEventListener('touchcancel', onTouchCancel, true)
  el.removeEventListener('mousedown', onMouseDown, true)
  el.removeEventListener('contextmenu', onContextMenu)
  window.removeEventListener('mousemove', onMouseMove, true)
  window.removeEventListener('mouseup', onMouseUp, true)
}

function fenceChipTail(): HTMLElement {
  const tail = document.createElement('div')
  tail.style.cssText =
    'width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid #FF5F5F'
  return tail
}

function fenceCenterMarkerContent(name: string): HTMLElement {
  const root = document.createElement('div')
  root.style.cssText = 'transform:translate(-50%,-100%)'
  const column = document.createElement('div')
  column.style.cssText = 'display:flex;flex-direction:column;align-items:center'
  const head = document.createElement('span')
  head.style.cssText =
    'max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;' +
    'padding:3px 8px;border-radius:10px;background:#FF5F5F;' +
    'box-shadow:0 2px 6px rgba(0,0,0,.18);font-size:12px;line-height:16px;font-weight:600;' +
    'color:#ffffff;pointer-events:none'
  head.textContent = name
  column.append(head, fenceChipTail())
  root.append(column)
  return root
}

function fenceCenterPinContent(): HTMLElement {
  const pin = document.createElement('img')
  pin.src = devicePinUrl
  pin.alt = ''
  pin.style.cssText = 'display:block;width:53px;height:53px'
  return pin
}

const NAME_CLEAR_SVG =
  '<svg viewBox="0 0 256 256" width="12" height="12" fill="currentColor" aria-hidden="true">' +
  '<path d="M208.49 191.51a12 12 0 0 1-17 17L128 145l-63.51 63.49a12 12 0 0 1-17-17L111 128L47.51 64.49a12 12 0 0 1 17-17L128 111l63.51-63.52a12 12 0 0 1 17 17L145 128Z"/></svg>'

const NAME_EDIT_SVG =
  '<svg viewBox="0 0 256 256" width="14" height="14" fill="currentColor" aria-hidden="true">' +
  '<path d="m227.31 73.37l-44.68-44.69a16 16 0 0 0-22.63 0L36.69 152A15.86 15.86 0 0 0 32 163.31V208a16 16 0 0 0 16 16h44.69a15.86 15.86 0 0 0 11.31-4.69L227.31 96a16 16 0 0 0 0-22.63M92.69 208H48v-44.69l88-88L180.69 120ZM192 108.68L147.31 64l24-24L216 84.68Z"/></svg>'

const NAME_CHIP_HEAD_CSS =
  'box-sizing:border-box;display:flex;align-items:center;max-width:200px;min-height:32px;' +
  'padding:6px 12px;border-radius:12px;background:#FF5F5F;' +
  'box-shadow:0 2px 6px rgba(0,0,0,.18);font-size:13px;line-height:20px;font-weight:600;' +
  'color:#ffffff;white-space:nowrap;pointer-events:auto;cursor:pointer'
const NAME_CHIP_TEXT_CSS =
  'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px'
const NAME_CHIP_EDIT_CSS = 'display:flex;margin-left:6px;flex-shrink:0;pointer-events:none'
const NAME_CHIP_CLEAR_CSS =
  'display:flex;margin-left:6px;flex-shrink:0;pointer-events:auto;cursor:pointer'
const NAME_CHIP_INPUT_CSS =
  'box-sizing:border-box;width:132px;height:20px;margin:0;padding:0;border:0;outline:0;' +
  'background:transparent;font:inherit;line-height:20px;color:inherit;' +
  '-webkit-user-select:text;user-select:text'

function fenceNameEditorContent(text: string, withInput: boolean): HTMLElement {
  const root = document.createElement('div')
  root.style.cssText = 'transform:translate(-50%,-100%)'
  const column = document.createElement('div')
  column.style.cssText = 'display:flex;flex-direction:column;align-items:center'
  const head = document.createElement('span')
  head.style.cssText = NAME_CHIP_HEAD_CSS
  if (withInput) {
    const field = document.createElement('input')
    field.type = 'text'
    field.value = text
    field.maxLength = MAX_NAME_LENGTH
    field.style.cssText = NAME_CHIP_INPUT_CSS
    field.addEventListener('keydown', onNameInputKeydown)
    field.addEventListener('blur', () => commitNameInput())
    nameInput = field
    const clear = document.createElement('span')
    clear.style.cssText = NAME_CHIP_CLEAR_CSS
    clear.innerHTML = NAME_CLEAR_SVG
    clear.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      field.value = ''
      field.focus()
    })
    head.append(field, clear)
  } else {
    const label = document.createElement('span')
    label.style.cssText = NAME_CHIP_TEXT_CSS
    label.textContent = text
    head.append(label)
    if (text !== t('device.fenceNameTapPrompt')) {
      const edit = document.createElement('span')
      edit.style.cssText = NAME_CHIP_EDIT_CSS
      edit.innerHTML = NAME_EDIT_SVG
      head.append(edit)
    }
  }
  head.addEventListener('click', () => openNameEditor())
  column.append(head, fenceChipTail())
  root.append(column)
  nameChipRoot = root
  return root
}

function editorNameDraft(): string {
  return fenceEditor?.data.value.name ?? ''
}

function openNameEditor(): void {
  if (!fenceCenterMarker || nameInputOpen || !fenceEditor) return
  nameInputOpen = true
  fenceCenterMarker.setContent(fenceNameEditorContent(editorNameDraft(), true))
  radiusLabel?.hide()
  nameInput?.focus()
}

function closeNameEditor(): void {
  if (!nameInputOpen) return
  nameInputOpen = false
  nameInput = null
  const text = editorNameDraft().trim() || t('device.fenceNameTapPrompt')
  fenceCenterMarker?.setContent(fenceNameEditorContent(text, false))
  radiusLabel?.show()
}

function commitNameInput(): void {
  if (!nameInputOpen) return
  const value = nameInput?.value ?? ''
  if (fenceEditor) fenceEditor.data.value.name = value
  closeNameEditor()
}

function onNameInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitNameInput()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeNameEditor()
  }
}

function isNameEditorTarget(event: Event): boolean {
  const target = event.target
  return target instanceof Element && nameChipRoot != null && nameChipRoot.contains(target)
}

function isSwitcherTarget(event: Event): boolean {
  const target = event.target
  const root = connectorSwitcher.value
  return target instanceof Element && root != null && root.contains(target)
}

const METERS_PER_DEGREE_LAT = 111_320
const RADIUS_HANDLE_SIZE = 20
const RADIUS_OVERLAY_MIN_PX = 48
const PENDING_FLOW_MS = 300
const PENDING_FLOW_SPACING_PX = 16
const PENDING_FLOW_MAX_MARKERS = 32
const PENDING_FLOW_MIN_PX = 24
const PENDING_CHEVRON_SIZE = 9
const PENDING_ROLL_SIZE = 10
const CONNECTOR_WEIGHT = 6
const CONNECTOR_DIR_WEIGHT = 4

function circleEdgePoint(center: AMapPoint, meters: number): AMapPoint {
  const bearing = (135 * Math.PI) / 180
  const dLat = (meters * Math.cos(bearing)) / METERS_PER_DEGREE_LAT
  const dLng =
    (meters * Math.sin(bearing)) /
    (METERS_PER_DEGREE_LAT * Math.max(Math.cos((center.lat * Math.PI) / 180), 1e-6))
  return { lng: center.lng + dLng, lat: center.lat + dLat }
}

function radiusHandleContent(): HTMLElement {
  const dot = document.createElement('div')
  dot.style.cssText =
    `box-sizing:border-box;width:${RADIUS_HANDLE_SIZE}px;height:${RADIUS_HANDLE_SIZE}px;` +
    'border-radius:50%;background:#2f7bf6;border:3px solid #ffffff;' +
    'box-shadow:0 0 4px rgba(0,0,0,.4);cursor:pointer;touch-action:none'
  return dot
}

function radiusLabelContent(radius: number, pill: LabelPillParams): HTMLElement {
  const root = document.createElement('span')
  const base =
    'display:inline-block;vertical-align:top;font-size:12px;line-height:16px;font-weight:600;' +
    'white-space:nowrap;pointer-events:none;transform:translate(-50%,-50%)'
  root.style.cssText = pill.halo
    ? `${base}color:${pill.color};` +
      'text-shadow:0 0 3px #ffffff,0 0 3px #ffffff,0 0 3px #ffffff,0 0 3px #ffffff'
    : `${base}padding:2px 8px;border-radius:10px;background:${pill.bg};box-shadow:${pill.shadow};` +
      `color:${pill.color}` +
      (pill.border ? `;border:${pill.border}` : '')
  root.textContent = t('device.fenceRadiusValue', { n: radius })
  return root
}

function isRadiusHandleTarget(event: Event): boolean {
  const target = event.target
  return target instanceof Element && radiusHandleRoot != null && radiusHandleRoot.contains(target)
}

function applyRadiusOverlayFade(root: HTMLElement, interactive = false): void {
  root.style.transition = 'opacity 200ms var(--ease-out)'
  root.style.opacity = radiusOverlaysHidden ? '0' : '1'
  if (interactive) root.style.pointerEvents = radiusOverlaysHidden ? 'none' : ''
}

function applyRadiusOverlayVisibility(): void {
  const opacity = radiusOverlaysHidden ? '0' : '1'
  for (const root of [radiusLabelRoot, radiusHandleRoot, oldRadiusLabelRoot]) {
    if (root) root.style.opacity = opacity
  }
  if (radiusHandleRoot) radiusHandleRoot.style.pointerEvents = radiusOverlaysHidden ? 'none' : ''
  const strokeOpacity = radiusOverlaysHidden ? 0 : 1
  radiusLine?.setOptions({ strokeOpacity })
  oldRadiusLine?.setOptions({ strokeOpacity })
}

function syncRadiusOverlayVisibility(): void {
  const fence = props.fence
  const mapValue = map.value
  if (!editorMode.value || !fence || !mapValue) return
  const center: AMapPoint = { lng: fence.lng, lat: fence.lat }
  const edgePixel = mapValue.lngLatToContainer(pointValue(circleEdgePoint(center, fence.radius)))
  const centerPixel = mapValue.lngLatToContainer(pointValue(center))
  const dx = edgePixel.getX() - centerPixel.getX()
  const dy = edgePixel.getY() - centerPixel.getY()
  const hidden = Math.hypot(dx, dy) < RADIUS_OVERLAY_MIN_PX
  if (hidden === radiusOverlaysHidden) return
  radiusOverlaysHidden = hidden
  if (hidden) cancelRadiusDrag()
  applyRadiusOverlayVisibility()
}

function multiTouch(event: Event): boolean {
  // SAFETY: touch events and the synthetic test events carry a touches list; mouse events leave it undefined and skip the check.
  const touches = (event as TouchEvent).touches
  return touches != null && touches.length > 1
}

function beginRadiusDrag(): void {
  if (radiusDrag) return
  radiusDrag = true
  window.addEventListener('touchmove', onRadiusDragTouchMove, { passive: false })
  window.addEventListener('touchend', onRadiusDragTouchEnd)
  window.addEventListener('touchcancel', onRadiusDragTouchEnd)
  window.addEventListener('mousemove', onRadiusDragMouseMove)
  window.addEventListener('mouseup', endRadiusDrag)
}

function unbindRadiusDrag(): void {
  radiusDrag = false
  window.removeEventListener('touchmove', onRadiusDragTouchMove)
  window.removeEventListener('touchend', onRadiusDragTouchEnd)
  window.removeEventListener('touchcancel', onRadiusDragTouchEnd)
  window.removeEventListener('mousemove', onRadiusDragMouseMove)
  window.removeEventListener('mouseup', endRadiusDrag)
}

function endRadiusDrag(): void {
  if (!radiusDrag) return
  unbindRadiusDrag()
  const focus = props.focus
  if (editorMode.value && focus) applyFocus(focus)
}

function cancelRadiusDrag(): void {
  if (!radiusDrag) return
  unbindRadiusDrag()
}

function stopHandleCapture(event: Event): void {
  if (isRadiusHandleTarget(event)) {
    event.stopPropagation()
    if (event.cancelable) event.preventDefault()
    if (event instanceof MouseEvent && event.button !== 0) return
    if (multiTouch(event)) {
      cancelRadiusDrag()
      return
    }
    beginRadiusDrag()
    return
  }
  if (isNameEditorTarget(event) || isSwitcherTarget(event)) event.stopPropagation()
  if (radiusDrag && multiTouch(event)) cancelRadiusDrag()
}

function onRadiusDragTouchMove(event: TouchEvent): void {
  if (event.touches.length > 1) {
    cancelRadiusDrag()
    return
  }
  if (event.cancelable) event.preventDefault()
  const touch = event.changedTouches[0] ?? event.touches[0]
  if (touch) moveRadiusHandle(touch.clientX, touch.clientY)
}

function onRadiusDragTouchEnd(event: TouchEvent): void {
  if (event.touches.length > 1) {
    cancelRadiusDrag()
    return
  }
  if (event.cancelable) event.preventDefault()
  endRadiusDrag()
}

function onRadiusDragMouseMove(event: MouseEvent): void {
  moveRadiusHandle(event.clientX, event.clientY)
}

function moveRadiusHandle(clientX: number, clientY: number): void {
  const fence = props.fence
  if (!fence) return
  const point = pressPoint(clientX, clientY)
  if (!point) return
  fenceEditor?.setRadius(distanceMeters(fence, point))
}

function onOverlayTap(overlay: AMapMarker | AMapCircle, handler: () => void): void {
  overlay.on('click', (event) => {
    suppressGhostMouseClick(event)
    handler()
  })
}

function emitOldFenceClick(): void {
  if (pressPicked) return
  emit('old-fence-click')
}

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
  fallback.textContent = Array.from(props.markerName?.trim() ?? '')[0] ?? '?'
  well.append(fallback)

  const avatar = props.markerAvatar
  if (avatar) {
    const image = document.createElement('img')
    image.alt = ''
    image.style.cssText =
      'position:absolute;left:0;top:0;width:36px;height:36px;border-radius:50%;object-fit:cover;opacity:0;transition:opacity 200ms var(--ease-out)'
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

function removeMeMarker(): void {
  if (!meMarker || !map.value) return
  map.value.remove([meMarker])
  meMarker = null
}

function syncMeMarker(me: AMapPoint | null | undefined): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  if (!me) {
    removeMeMarker()
    return
  }
  if (!meMarker) {
    meMarker = new amapValue.Marker({
      position: pointValue(me),
      title: t('device.myLocation'),
      content:
        '<div style="width:14px;height:14px;border-radius:50%;background:#2f7bf6;border:3px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.4)"></div>',
      offset: [-10, -10],
      bubble: editorMode.value,
    })
    if (!editorMode.value) onOverlayTap(meMarker, () => emit('me-marker-click'))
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
  radiusLine = null
  radiusHandle = null
  radiusHandleRoot = null
  radiusLabel = null
  radiusLabelRoot = null
  oldRadiusLine = null
  oldRadiusLabelRoot = null
  stopPendingFlow()
  radiusOverlaysSeed = null
  fenceCircleOverlay = null
  fenceCenterMarker = null
  nameChipRoot = null
  nameInput = null
  nameInputOpen = false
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
  if (editorMode.value) return
  if (!meFitPending || !meIsNear(props.me)) return
  meFitPending = false
  meFitIncluded = true
  fittedSignature = viewerFitSignature()
  fitViewer(true)
}

let centeredPoint: AMapPoint | null = null

function radiusSeedStale(fence: DeviceFence): boolean {
  const seed = radiusOverlaysSeed
  return (
    seed == null ||
    seed.lng !== fence.lng ||
    seed.lat !== fence.lat ||
    seed.name !== fence.name ||
    radiusLine == null ||
    radiusHandle == null ||
    radiusLabel == null
  )
}

function updateRadiusOverlays(fence: DeviceFence): void {
  const center: AMapPoint = { lng: fence.lng, lat: fence.lat }
  const edge = circleEdgePoint(center, fence.radius)
  radiusLine?.setPath([pointValue(center), pointValue(edge)])
  radiusHandle?.setPosition(pointValue(edge))
  radiusLabel?.setPosition(pointValue(circleEdgePoint(center, fence.radius / 2)))
  const labelRoot = radiusLabelContent(fence.radius, scheme.value.labelPill)
  applyRadiusOverlayFade(labelRoot)
  radiusLabel?.setContent(labelRoot)
  radiusLabelRoot = labelRoot
  fenceCircleOverlay?.setRadius(fence.radius)
  syncRadiusOverlayVisibility()
}

interface RadiusScale {
  line: AMapPolyline
  label: AMapMarker
  labelRoot: HTMLElement
  handle?: AMapMarker
  handleRoot?: HTMLElement
}

function pushRadiusScale(
  nextOverlays: AMapOverlay[],
  center: AMapPoint,
  radius: number,
  withHandle: boolean,
  style: SchemeStyle,
): RadiusScale | null {
  const amapValue = amap.value
  if (!amapValue) return null
  const edge = circleEdgePoint(center, radius)
  const lineOptions: ConstructorParameters<AMapApi['Polyline']>[0] = {
    path: [pointValue(center), pointValue(edge)],
    strokeColor: resolveVarColor(style.radiusLine.color),
    strokeWeight: style.radiusLine.weight,
    strokeOpacity: style.radiusLine.opacity,
    lineJoin: 'round',
    lineCap: 'round',
  }
  if (style.radiusLine.dash) {
    lineOptions.strokeStyle = 'dashed'
    lineOptions.strokeDasharray = style.radiusLine.dash
  }
  const line = new amapValue.Polyline(lineOptions)
  nextOverlays.push(line)
  const labelRoot = radiusLabelContent(radius, style.labelPill)
  applyRadiusOverlayFade(labelRoot)
  const label = new amapValue.Marker({
    position: pointValue(circleEdgePoint(center, radius / 2)),
    content: labelRoot,
    offset: [0, 0],
    bubble: withHandle,
    zIndex: withHandle ? 129 : 127,
  })
  nextOverlays.push(label)
  if (!withHandle) return { line, label, labelRoot }
  const handleRoot = radiusHandleContent()
  applyRadiusOverlayFade(handleRoot, true)
  const handle = new amapValue.Marker({
    position: pointValue(edge),
    title: t('device.fenceRadius'),
    content: handleRoot,
    offset: [-RADIUS_HANDLE_SIZE / 2, -RADIUS_HANDLE_SIZE / 2],
    bubble: true,
    zIndex: 130,
  })
  nextOverlays.push(handle)
  return { line, label, labelRoot, handle, handleRoot }
}

function createOldRadiusOverlays(
  nextOverlays: AMapOverlay[],
  from: AMapPoint & { radius: number },
): void {
  const scale = pushRadiusScale(
    nextOverlays,
    { lng: from.lng, lat: from.lat },
    from.radius,
    false,
    NEUTRAL_SCALE,
  )
  if (!scale) return
  oldRadiusLine = scale.line
  oldRadiusLabelRoot = scale.labelRoot
}

function createRadiusOverlays(nextOverlays: AMapOverlay[], fence: DeviceFence): void {
  const center: AMapPoint = { lng: fence.lng, lat: fence.lat }
  const scale = pushRadiusScale(nextOverlays, center, fence.radius, true, scheme.value)
  if (!scale?.handle || !scale.handleRoot) return
  radiusOverlaysSeed = { lng: center.lng, lat: center.lat, name: fence.name }
  radiusLine = scale.line
  radiusHandle = scale.handle
  radiusHandleRoot = scale.handleRoot
  radiusLabel = scale.label
  radiusLabelRoot = scale.labelRoot
}

function bearingDeg(from: AMapPoint, to: AMapPoint): number {
  const dLng = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180)
  const dLat = to.lat - from.lat
  return (Math.atan2(dLng, dLat) * 180) / Math.PI
}

function pendingChevronSvg(color: string, size: number): string {
  return (
    '<svg viewBox="0 0 100 100" width="' +
    size +
    '" height="' +
    size +
    '" fill="none" aria-hidden="true">' +
    '<path d="M30 20 L72 50 L30 80" stroke="' +
    color +
    '" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  )
}

function pendingChevronContent(bearing: number, color: string, size: number): HTMLElement {
  const root = document.createElement('div')
  root.style.cssText =
    `width:${size}px;height:${size}px;` +
    `transform:rotate(${(bearing - 90).toFixed(1)}deg);pointer-events:none`
  root.innerHTML = pendingChevronSvg(color, size)
  return root
}

function pendingSegmentLength(from: AMapPoint, to: AMapPoint): number {
  const mapValue = map.value
  if (!mapValue) return 0
  const a = mapValue.lngLatToContainer(pointValue(from))
  const b = mapValue.lngLatToContainer(pointValue(to))
  return Math.hypot(b.getX() - a.getX(), b.getY() - a.getY())
}

function movePendingFlow(now: number): void {
  pendingFlowFrame = null
  const from = pendingFlowFrom
  const to = pendingFlowTo
  if (!from || !to) return
  const count = pendingFlowMarkers.length
  const progress = ((now - pendingFlowStartedAt) % PENDING_FLOW_MS) / PENDING_FLOW_MS
  const cell = 1 / count
  for (let index = 0; index < count; index++) {
    const fraction = (index * cell + progress * cell) % 1
    pendingFlowMarkers[index]?.setPosition([
      from.lng + (to.lng - from.lng) * fraction,
      from.lat + (to.lat - from.lat) * fraction,
    ])
  }
  pendingFlowFrame = window.requestAnimationFrame(movePendingFlow)
}

function pendingConnectorLine(
  amapValue: AMapApi,
  path: [number, number][],
  overrides: {
    color: string
    weight: number
    opacity: number
    dashed?: boolean
    showDir?: boolean
  },
): AMapPolyline {
  const options: ConstructorParameters<AMapApi['Polyline']>[0] = {
    path,
    strokeColor: resolveVarColor(overrides.color),
    strokeWeight: overrides.weight,
    strokeOpacity: overrides.opacity,
    lineJoin: 'round',
    lineCap: 'round',
  }
  if (overrides.dashed) {
    options.strokeStyle = 'dashed'
    options.strokeDasharray = [6, 6]
  }
  if (overrides.showDir) options.showDir = true
  return new amapValue.Polyline(options)
}

function startPendingFlowMarkers(
  nextOverlays: AMapOverlay[],
  from: AMapPoint,
  to: AMapPoint,
): void {
  const amapValue = amap.value
  if (!amapValue) return
  const length = pendingSegmentLength(from, to)
  const count =
    length < PENDING_FLOW_MIN_PX
      ? 1
      : Math.min(PENDING_FLOW_MAX_MARKERS, Math.ceil(length / PENDING_FLOW_SPACING_PX))
  const bearing = bearingDeg(from, to)
  const connector = scheme.value.connector
  const rolling = connector.style === 'roll-arrows'
  const size = rolling ? PENDING_ROLL_SIZE : PENDING_CHEVRON_SIZE
  const color = connector.chevron ?? CONNECTOR_GRAY
  for (let index = 0; index < count; index++) {
    const fraction = index / count
    const marker = new amapValue.Marker({
      position: [
        from.lng + (to.lng - from.lng) * fraction,
        from.lat + (to.lat - from.lat) * fraction,
      ],
      content: pendingChevronContent(bearing, color, size),
      offset: [-size / 2, -size / 2],
      bubble: false,
      zIndex: 131,
    })
    pendingFlowMarkers.push(marker)
    nextOverlays.push(marker)
  }
  pendingFlowFrame = window.requestAnimationFrame(movePendingFlow)
}

function buildPendingConnector(nextOverlays: AMapOverlay[], from: AMapPoint, to: AMapPoint): void {
  const amapValue = amap.value
  if (!amapValue || (from.lng === to.lng && from.lat === to.lat)) return
  pendingFlowFrom = from
  pendingFlowTo = to
  pendingFlowStartedAt = performance.now()
  const path = [pointValue(from), pointValue(to)]
  const connector = scheme.value.connector
  if (connector.style === 'static-dash') {
    pendingFlowOverlays.push(
      pendingConnectorLine(amapValue, path, {
        color: CONNECTOR_GRAY,
        weight: connector.weight ?? 2,
        opacity: 1,
        dashed: true,
      }),
    )
  } else if (connector.style === 'texture-arrows') {
    pendingFlowOverlays.push(
      pendingConnectorLine(amapValue, path, {
        color: connector.underlay ?? CONNECTOR_GRAY,
        weight: CONNECTOR_WEIGHT,
        opacity: 0.85,
      }),
      pendingConnectorLine(amapValue, path, {
        color: connector.dir ?? CONNECTOR_WHITE,
        weight: CONNECTOR_DIR_WEIGHT,
        opacity: 1,
        showDir: true,
      }),
    )
  } else if (connector.style === 'roll-arrows') {
    pendingFlowOverlays.push(
      pendingConnectorLine(amapValue, path, {
        color: connector.underlay ?? CONNECTOR_GRAY,
        weight: CONNECTOR_WEIGHT,
        opacity: 0.85,
      }),
    )
  }
  if (connector.style === 'flow-chevrons' || connector.style === 'roll-arrows') {
    startPendingFlowMarkers(nextOverlays, from, to)
  }
  if (pendingFlowOverlays.length > 0) nextOverlays.push(...pendingFlowOverlays)
}

function stopPendingFlow(): void {
  if (pendingFlowFrame != null) {
    window.cancelAnimationFrame(pendingFlowFrame)
    pendingFlowFrame = null
  }
  pendingFlowMarkers = []
  pendingFlowOverlays = []
  pendingFlowFrom = null
  pendingFlowTo = null
}

function removePendingSchemeMembers(): void {
  const members: AMapOverlay[] = [...pendingFlowOverlays, ...pendingFlowMarkers]
  if (radiusLine) members.push(radiusLine)
  if (radiusLabel) members.push(radiusLabel)
  if (radiusHandle) members.push(radiusHandle)
  if (map.value && members.length > 0) map.value.remove(members)
  if (members.length > 0) {
    overlays.value = overlays.value.filter((overlay) => !members.includes(overlay))
  }
  stopPendingFlow()
  radiusLine = null
  radiusHandle = null
  radiusHandleRoot = null
  radiusLabel = null
  radiusLabelRoot = null
}

function setScheme(next: FenceScheme): void {
  if (next.id === scheme.value.id) return
  scheme.value = next
  persistScheme(next)
  const from = pendingFlowFrom
  const to = pendingFlowTo
  const fence = props.fence
  if (!from || !to || !fence) return
  removePendingSchemeMembers()
  const nextOverlays: AMapOverlay[] = []
  buildPendingConnector(nextOverlays, from, to)
  createRadiusOverlays(nextOverlays, fence)
  if (nextOverlays.length > 0) {
    overlays.value = [...overlays.value, ...nextOverlays]
    map.value?.add(nextOverlays)
  }
  applyRadiusOverlayVisibility()
  if (nameInputOpen) radiusLabel?.hide()
}

function drawOverlays(): void {
  if (!map.value || !amap.value) return
  if (nameInputOpen) commitNameInput()
  const fence = props.fence
  if (editorMode.value && fence && !radiusSeedStale(fence)) {
    updateRadiusOverlays(fence)
    return
  }
  removeOverlays()
  const center = props.center
  if (!centeredPoint || centeredPoint.lng !== center.lng || centeredPoint.lat !== center.lat) {
    centeredPoint = { lng: center.lng, lat: center.lat }
    if (!editorMode.value && !props.focus) map.value.setCenter(pointValue(center))
  }
  fenceCircleForFit = null
  deviceMarkerForFit = null

  const nextOverlays: AMapOverlay[] = []
  syncDeviceMarker()
  if (props.fenceFrom) {
    if (props.fence) buildPendingConnector(nextOverlays, props.fenceFrom, props.fence)
    const oldPin = new amap.value.Marker({
      position: pointValue(props.fenceFrom),
      content: `<img src="${devicePinUrl}" alt="" style="width:36px;height:36px;opacity:0.55">`,
      offset: [-18, -36],
      bubble: false,
    })
    onOverlayTap(oldPin, emitOldFenceClick)
    nextOverlays.push(oldPin)
    if (props.fenceFrom.radius != null) {
      const oldCircle = new amap.value.Circle({
        center: pointValue(props.fenceFrom),
        radius: props.fenceFrom.radius,
        strokeColor: '#6b6b6c',
        strokeWeight: 2,
        fillColor: '#000000',
        fillOpacity: 0.08,
        bubble: false,
      })
      onOverlayTap(oldCircle, emitOldFenceClick)
      nextOverlays.push(oldCircle)
      createOldRadiusOverlays(nextOverlays, props.fenceFrom)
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
      bubble: editorMode.value,
    })
    fenceCircleOverlay = fenceCircle
    nextOverlays.push(fenceCircle)
    if (!editorMode.value) onOverlayTap(fenceCircle, () => emit('fence-click'))
    const label = props.fence.name.trim()
    const editingCenter = editorMode.value
    const fenceCenter = new amap.value.Marker({
      position: pointValue(props.fence),
      title: t('device.fenceCenter'),
      content: editingCenter
        ? fenceNameEditorContent(label || t('device.fenceNameTapPrompt'), false)
        : label
          ? fenceCenterMarkerContent(label)
          : fenceCenterPinContent(),
      offset: editingCenter || label ? [0, 0] : [-26.5, -51],
      bubble: editorMode.value,
    })
    if (editingCenter) fenceCenterMarker = fenceCenter
    else onOverlayTap(fenceCenter, () => emit('fence-click'))
    nextOverlays.push(fenceCenter)
    fenceCircleForFit = fenceCircle
  }
  if (editorMode.value && props.fence) {
    createRadiusOverlays(nextOverlays, props.fence)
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
  syncRadiusOverlayVisibility()
  syncMeMarker(props.me)
  if (editorMode.value) return
  if (props.focus) return
  if (viewerFitSignature() === fittedSignature) return
  meFitIncluded = meIsNear(props.me)
  meFitPending = !meFitIncluded
  fittedSignature = viewerFitSignature()
  fitViewer(meFitIncluded)
}

onMounted(async () => {
  try {
    syncPickerSurface()
    amap.value = await loadAMap()
    if (!container.value || !amap.value) return
    const initialStyle = currentMapStyle()
    map.value = new amap.value.Map(container.value, {
      center: pointValue(props.center),
      zoom: 14,
      viewMode: '2D',
      resizeEnable: true,
      mapStyle: initialStyle,
    })
    appliedMapStyle = initialStyle
    observeTheme()
    if (editorMode.value) bindPickerGestures()
    map.value.on('click', (event) => {
      suppressGhostMouseClick(event)
      emit('map-interaction')
    })
    map.value.on('dragstart', () => emit('map-interaction'))
    map.value.on('zoomend', syncRadiusOverlayVisibility)
    drawOverlays()
    if (props.focus) applyFocus(props.focus)
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason)
  }
})

function applyFocus(focus: MapFocus): void {
  if (focus.kind === 'point') {
    focusPoint(focus.point)
    return
  }
  let bounds: [number, number, number, number] | null = null
  if (focus.kind === 'circle') bounds = circleBounds(focus.circle)
  else if (focus.points.length > 0) bounds = boundsOf(focus.points)
  if (!bounds) return
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  const [west, south, east, north] = bounds
  if (west === east && south === north) {
    if (focus.kind === 'circle') focusPoint(focus.circle)
    else if (focus.points[0]) focusPoint(focus.points[0])
    return
  }
  mapValue.setBounds(new amapValue.Bounds([west, south], [east, north]), prefersReducedMotion(), [
    FIT_AVOID_TOP,
    Math.max(FIT_AVOID_TOP, props.bottomInset + FIT_AVOID_MARGIN),
    FIT_AVOID_SIDES,
    FIT_AVOID_SIDES,
  ])
}

function focusPoint(point: AMapPoint): void {
  const mapValue = map.value
  const amapValue = amap.value
  if (!mapValue || !amapValue) return
  const currentZoom = mapValue.getZoom()
  const zoom = Math.max(currentZoom, FOCUS_ZOOM)
  const pixel = mapValue.lngLatToContainer(pointValue(point))
  const shift = (props.bottomInset / 2) * 2 ** (currentZoom - zoom)
  const target = mapValue.containerToLngLat(new amapValue.Pixel(pixel.getX(), pixel.getY() + shift))
  mapValue.setZoomAndCenter(zoom, [target.lng, target.lat], prefersReducedMotion())
}

function centerOnMe(): void {
  if (map.value && props.me) map.value.setCenter(pointValue(props.me), prefersReducedMotion())
}

function onMyLocationClick(): void {
  centerOnMe()
  emit('my-location-click')
}

function zoomIn(): void {
  map.value?.zoomIn()
}

function zoomOut(): void {
  map.value?.zoomOut()
}

watch(
  () => props.editing,
  (now, before) => {
    if (now === before) return
    syncPickerSurface()
    if (now) {
      bindPickerGestures()
      removeMeMarker()
      drawOverlays()
      return
    }
    cancelPress()
    hideTapHint()
    endRadiusDrag()
    unbindPickerGestures()
    removeMeMarker()
    fittedSignature = null
    drawOverlays()
  },
)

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
  () => props.me,
  (me) => syncMeMarker(me),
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
  [() => props.focus, () => props.bottomInset],
  ([focus, inset], [previousFocus, previousInset]) => {
    if (!focus) return
    if (radiusDrag) return
    if (focus === previousFocus && !(props.editing && inset !== previousInset)) return
    applyFocus(focus)
  },
)

let teardownCanvases: HTMLCanvasElement[] = []

onBeforeUnmount(() => {
  unbindPickerGestures()
  teardownCanvases = container.value ? [...container.value.querySelectorAll('canvas')] : []
})

onUnmounted(() => {
  cancelPress()
  hideTapHint()
  endRadiusDrag()
  stopObservingTheme()
  appliedMapStyle = null
  removeOverlays()
  removeMeMarker()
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
  <div class="map-surface relative z-0 h-full w-full overflow-hidden bg-surface-muted">
    <div ref="container" class="relative z-0 h-full w-full" />

    <button
      type="button"
      class="press bottom-20 left-4 h-12 w-12 absolute flex items-center justify-center rounded-xl bg-surface-elevated shadow-lg"
      :aria-label="t('device.myLocation')"
      @click="onMyLocationClick"
    >
      <span class="i-ph-crosshair-simple-bold text-2xl text-text-primary" aria-hidden="true" />
    </button>
    <div class="right-4 bottom-16 absolute flex flex-col space-y-1.5">
      <button
        type="button"
        class="press h-11 w-11 flex items-center justify-center rounded-lg border border-fill bg-surface-elevated text-header text-text-primary shadow-sm"
        aria-label="+"
        @click="zoomIn"
      >
        <span class="i-ph-plus-bold text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="press h-11 w-11 flex items-center justify-center rounded-lg border border-fill bg-surface-elevated text-header text-text-primary shadow-sm"
        aria-label="-"
        @click="zoomOut"
      >
        <span class="i-ph-minus-bold text-xl" aria-hidden="true" />
      </button>
    </div>

    <div
      v-if="pendingFlowActive"
      ref="connectorSwitcher"
      class="fence-conn-switcher absolute top-3 right-20 z-20 flex rounded-full bg-surface-elevated shadow-lg"
    >
      <button
        v-for="option in SCHEMES"
        :key="option.id"
        type="button"
        class="press-tint h-8 flex-none whitespace-nowrap rounded-full px-1 text-[11px] font-medium"
        :class="option.id === scheme.id ? 'chip-selected' : 'chip-unselected'"
        :aria-pressed="option.id === scheme.id"
        @click="setScheme(option)"
      >
        {{ option.label }}
      </button>
    </div>

    <p
      v-if="tapHint"
      role="status"
      class="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-surface-elevated px-4 py-2 text-small text-text-secondary shadow-lg"
      :style="{ top: tapHintTop }"
    >
      {{ t('device.fenceLongPressHint') }}
    </p>

    <div
      v-if="error"
      class="absolute inset-0 flex items-center justify-center bg-surface-muted/90 p-8 text-center text-body text-text-secondary"
    >
      {{ t('device.mapUnavailable') }}
    </div>
  </div>
</template>

<style scoped>
.map-surface {
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
}
</style>
