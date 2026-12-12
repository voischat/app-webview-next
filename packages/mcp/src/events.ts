import * as v from 'valibot'
import type { JsonValue } from './json.ts'
import {
  JsonValueSchema,
  asJsonObject,
  describeIssues,
  parseJson,
  readNumber,
  readString,
} from './json.ts'
import { redactText } from './redact.ts'

export interface GestureBreadcrumb {
  at: number
  gesture: string
  targetPath: string
  route: string
}

export const GESTURE_KINDS = [
  'pointerdown',
  'pointerup',
  'pointercancel',
  'touchstart',
  'touchend',
  'click',
  'scroll',
] as const

export const ERROR_SOURCES = ['window', 'unhandledrejection', 'vue', 'console'] as const

export interface DebugEvent {
  type: string
  receivedAt?: number
  event?: string
  url?: string
  title?: string
  visible?: boolean
  level?: string
  args?: JsonValue[]
  message?: string
  source?: string
  line?: number
  column?: number
  stack?: string
  method?: string
  status?: number
  duration?: number
  requestBody?: JsonValue
  responseBody?: JsonValue
  error?: string
  direction?: string
  protocol?: string
  callbackName?: string
  data?: JsonValue
  gesture?: string
  targetPath?: string
  x?: number
  y?: number
  route?: string
  errorSource?: string
  trail?: GestureBreadcrumb[]
}

export const DEBUG_EVENT_TYPES = [
  'lifecycle',
  'network',
  'console',
  'bridge',
  'error',
  'gesture',
] as const

const DebugEventSchema = v.object({
  type: v.string(),
  receivedAt: v.optional(v.number()),
  event: v.optional(v.string()),
  url: v.optional(v.string()),
  title: v.optional(v.string()),
  visible: v.optional(v.boolean()),
  level: v.optional(v.string()),
  args: v.optional(v.array(JsonValueSchema)),
  message: v.optional(v.string()),
  source: v.optional(v.string()),
  line: v.optional(v.number()),
  column: v.optional(v.number()),
  stack: v.optional(v.string()),
  method: v.optional(v.string()),
  status: v.optional(v.number()),
  duration: v.optional(v.number()),
  requestBody: v.optional(JsonValueSchema),
  responseBody: v.optional(JsonValueSchema),
  error: v.optional(v.string()),
  direction: v.optional(v.string()),
  protocol: v.optional(v.string()),
  callbackName: v.optional(v.string()),
  data: v.optional(JsonValueSchema),
  gesture: v.optional(v.string()),
  targetPath: v.optional(v.string()),
  x: v.optional(v.number()),
  y: v.optional(v.number()),
  route: v.optional(v.string()),
  errorSource: v.optional(v.string()),
  trail: v.optional(
    v.array(
      v.object({
        at: v.number(),
        gesture: v.string(),
        targetPath: v.string(),
        route: v.string(),
      }),
    ),
  ),
})

interface ParsedEventLine {
  event?: DebugEvent
  reason?: string
}

export interface EventsFileRead {
  events: DebugEvent[]
  skipped: number
}

export interface EventSelection {
  matched: DebugEvent[]
  selected: DebugEvent[]
}

function parseDebugEvent(line: string): ParsedEventLine {
  const text = line.trim()
  if (text === '') return {}
  const raw = parseJson(text)
  if (raw === undefined) return { reason: 'not JSON' }
  const decoded = v.safeParse(DebugEventSchema, raw)
  if (!decoded.success) return { reason: describeIssues(decoded.issues) }
  return { event: decoded.output }
}

export function readEventsFile(content: string): EventsFileRead {
  const events: DebugEvent[] = []
  let skipped = 0
  for (const line of content.split('\n')) {
    const { event, reason } = parseDebugEvent(line)
    if (event) events.push(event)
    else if (reason) skipped += 1
  }
  return { events, skipped }
}

export function countByType(events: DebugEvent[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const event of events) {
    counts.set(event.type, (counts.get(event.type) ?? 0) + 1)
  }
  return counts
}

export function selectEvents(
  events: DebugEvent[],
  filters: { type?: string; query?: string; limit: number },
): EventSelection {
  const needle = filters.query?.toLowerCase()
  const matched = events.filter((event) => {
    if (filters.type !== undefined && event.type !== filters.type) return false
    if (
      needle !== undefined &&
      needle !== '' &&
      !JSON.stringify(event).toLowerCase().includes(needle)
    ) {
      return false
    }
    return true
  })
  return { matched, selected: matched.slice(-filters.limit) }
}

export interface BridgeTimelineEntry {
  receivedAt?: number
  direction?: string
  protocol?: string
  errcode?: number
  errmsg?: string
}

export interface BridgeSummaryGroup {
  protocol: string
  direction: string
  count: number
  errcodes: Record<string, number>
  firstAt?: number
  lastAt?: number
}

export interface BridgeSummary {
  total: number
  groups: BridgeSummaryGroup[]
  nonZeroErrcodes: Record<string, number>
}

export interface UiCaptureAgreement {
  text: string
  agreed: boolean
  source?: 'bridge' | 'network'
  protocol?: string
  direction?: string
  receivedAt?: number
}

interface BridgeReplyFields {
  errcode?: number
  errmsg?: string
}

function bridgeReplyFields(event: DebugEvent): BridgeReplyFields {
  const data = asJsonObject(event.data)
  if (data === undefined) return {}
  const errmsg = readString(data, 'errmsg')
  return {
    errcode: readNumber(data, 'errcode'),
    errmsg: errmsg === undefined ? undefined : truncate(redactText(errmsg)),
  }
}

export function bridgeTimeline(events: DebugEvent[]): BridgeTimelineEntry[] {
  return events
    .filter((event) => event.type === 'bridge')
    .map((event) => ({
      receivedAt: event.receivedAt,
      direction: event.direction,
      protocol: event.protocol,
      ...bridgeReplyFields(event),
    }))
}

export function summarizeBridge(events: DebugEvent[]): BridgeSummary {
  const groups = new Map<string, BridgeSummaryGroup>()
  const nonZeroErrcodes: Record<string, number> = {}
  let total = 0
  for (const entry of bridgeTimeline(events)) {
    total += 1
    const protocol = entry.protocol ?? '?'
    const direction = entry.direction ?? '?'
    const key = `${protocol}\u0000${direction}`
    let group = groups.get(key)
    if (group === undefined) {
      group = {
        protocol,
        direction,
        count: 0,
        errcodes: {},
        firstAt: entry.receivedAt,
        lastAt: entry.receivedAt,
      }
      groups.set(key, group)
    }
    group.count += 1
    if (group.firstAt === undefined) group.firstAt = entry.receivedAt
    if (entry.receivedAt !== undefined) group.lastAt = entry.receivedAt
    if (entry.errcode !== undefined) {
      const code = String(entry.errcode)
      group.errcodes[code] = (group.errcodes[code] ?? 0) + 1
      if (entry.errcode !== 0) {
        nonZeroErrcodes[code] = (nonZeroErrcodes[code] ?? 0) + 1
      }
    }
  }
  return { total, groups: [...groups.values()], nonZeroErrcodes }
}

export function formatBridgeSummary(summary: BridgeSummary): string[] {
  if (summary.total === 0) return []
  const codes = Object.entries(summary.nonZeroErrcodes)
  const errcodeText =
    codes.length === 0
      ? ''
      : `, non-zero errcodes ${codes.map(([code, count]) => `${code}x${count}`).join(',')}`
  return [
    `bridge summary: ${summary.total} events${errcodeText}`,
    ...summary.groups.map((group) => {
      const errcodes = Object.entries(group.errcodes)
      const codeText =
        errcodes.length === 0
          ? ''
          : ` errcodes ${errcodes.map(([code, count]) => `${code}x${count}`).join(',')}`
      const span =
        group.firstAt === undefined
          ? ''
          : ` first ${new Date(group.firstAt).toISOString()} last ${new Date(group.lastAt ?? group.firstAt).toISOString()}`
      return `  ${group.protocol} ${group.direction} x${group.count}${codeText}${span}`
    }),
  ]
}

export function formatBridgeTimeline(entries: BridgeTimelineEntry[], limit = 20): string[] {
  if (entries.length === 0) return []
  const shown = entries.slice(-limit)
  const hidden = entries.length - shown.length
  const lines = shown.map((entry) => {
    const errcode = entry.errcode === undefined ? '' : ` errcode ${entry.errcode}`
    const errmsg = entry.errmsg === undefined ? '' : ` ${entry.errmsg}`
    return `  ${formatClockMs(entry.receivedAt)}${entry.direction ?? '?'} ${entry.protocol ?? '?'}${errcode}${errmsg}`
  })
  return hidden > 0 ? [`  (+${hidden} earlier)`, ...lines] : lines
}

export function agreeUiCapture(text: string, events: DebugEvent[]): UiCaptureAgreement {
  const needle = text.trim().toLowerCase()
  if (needle === '') return { text, agreed: false }

  const bridgeReplies = events.filter(
    (event) => event.type === 'bridge' && event.direction === 'receive',
  )
  for (let index = bridgeReplies.length - 1; index >= 0; index -= 1) {
    const event = bridgeReplies[index]
    if (event?.data === undefined) continue
    if (!redactText(event.data).toLowerCase().includes(needle)) continue
    return {
      text,
      agreed: true,
      source: 'bridge',
      protocol: event.protocol,
      direction: event.direction,
      receivedAt: event.receivedAt,
    }
  }

  const networkReplies = events.filter(
    (event) => event.type === 'network' && event.responseBody !== undefined,
  )
  for (let index = networkReplies.length - 1; index >= 0; index -= 1) {
    const event = networkReplies[index]
    if (event?.responseBody === undefined) continue
    if (!redactText(event.responseBody).toLowerCase().includes(needle)) continue
    return { text, agreed: true, source: 'network', receivedAt: event.receivedAt }
  }

  return { text, agreed: false }
}

export function formatAgreement(agreement: UiCaptureAgreement, eventCount: number): string {
  if (!agreement.agreed) {
    return `not agreed: ${JSON.stringify(agreement.text)} appears in no bridge reply or network response body (${eventCount} events)`
  }
  const where =
    agreement.source === 'bridge'
      ? `bridge ${agreement.direction ?? '?'} ${agreement.protocol ?? '?'}`
      : 'a network response body'
  const at =
    agreement.receivedAt === undefined ? '' : ` at ${formatClockMs(agreement.receivedAt).trim()}`
  return `agreed: ${JSON.stringify(agreement.text)} appears in ${where}${at}`
}

const VALUE_LIMIT = 240

export function truncateText(text: string, limit: number): string {
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}...(+${(text.length - limit).toLocaleString('en-US')} chars)`
}

function truncate(text: string): string {
  return truncateText(text, VALUE_LIMIT)
}

function formatValue(value: JsonValue | undefined): string {
  if (value === undefined) return ''
  return truncate(redactText(value))
}

function formatUrl(url: string | undefined): string {
  return url === undefined ? '' : redactText(url)
}

function formatTime(ms: number): string {
  const date = new Date(ms)
  const part = (value: number) => String(value).padStart(2, '0')
  return `${part(date.getHours())}:${part(date.getMinutes())}:${part(date.getSeconds())}`
}

function formatClockMs(ms: number | undefined): string {
  if (ms === undefined) return ''
  const millis = String(new Date(ms).getMilliseconds()).padStart(3, '0')
  return `${formatTime(ms)}.${millis} `
}

function formatClock(ms: number | undefined): string {
  return ms === undefined ? '' : `${formatTime(ms)} `
}

export function formatDebugEvent(event: DebugEvent): string {
  const at = formatClock(event.receivedAt)
  if (event.type === 'lifecycle') {
    const visibility =
      event.visible === false ? ' (background)' : event.visible === true ? ' (foreground)' : ''
    return `${at}${event.event ?? 'event'}  ${formatUrl(event.url)}${visibility}`
  }
  if (event.type === 'network') {
    const failure = event.error ? ` ERROR: ${event.error}` : ''
    const status = event.status === undefined ? '-' : String(event.status)
    const duration = event.duration === undefined ? '-' : String(event.duration)
    return `${at}[${event.method ?? 'GET'} ${status} ${duration}ms] ${formatUrl(event.url)}${failure}`
  }
  if (event.type === 'console') {
    const parts = (event.args ?? []).map((arg) => formatValue(arg)).filter((arg) => arg !== '')
    return `${at}[console:${event.level ?? 'log'}] ${parts.join(' ')}`
  }
  if (event.type === 'bridge') {
    const callback = event.callbackName ? ` callback=${event.callbackName}` : ''
    return `${at}[bridge:${event.direction ?? '?'}] ${event.protocol ?? '?'}${callback} ${formatValue(event.data)}`
  }
  if (event.type === 'gesture') {
    const at2 = event.x === undefined || event.y === undefined ? '' : ` @ ${event.x},${event.y}`
    const trail = event.trail === undefined ? '' : ` trail=${event.trail.length}`
    return `${at}[gesture:${event.gesture ?? '?'}] ${event.targetPath ?? ''}${at2} ${event.route ?? ''}${trail}`
  }
  if (event.type === 'error') {
    const where = event.source
      ? ` (${event.source}:${event.line ?? '?'}:${event.column ?? '?'})`
      : ''
    const origin = event.errorSource ? ` [${event.errorSource}]` : ''
    return `${at}[JS ERROR${origin}] ${truncate(event.message ?? 'Unknown error')}${where}`
  }
  const raw = parseJson(JSON.stringify(event))
  return `${at}[${event.type}] ${raw === undefined ? '' : truncate(redactText(raw))}`
}
