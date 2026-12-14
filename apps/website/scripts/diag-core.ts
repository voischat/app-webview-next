/* oxlint-disable anti-slop/no-runtime-typeof -- These scripts classify untyped debug-capture JSON at its boundary, where typeof is the only honest narrowing. */
import { createHash } from 'node:crypto'
import { basename } from 'node:path'

export type DiagValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | DiagValue[]
  | { [key: string]: DiagValue }

export type DiagClient = {
  platform?: string
  engine?: string
  engineVersion?: string
  osVersion?: string
}

export type DiagSession = {
  worktree?: string
  branch?: string
  commit?: string
  host?: string
  port?: number
  startedAt?: number
  client?: DiagClient
}

export type DiagEvent = {
  type?: string
  receivedAt?: number
  errorSource?: string
  message?: string
  stack?: string
  direction?: string
  protocol?: string
  data?: { errcode?: string | number; errmsg?: string }
  method?: string
  status?: number
  url?: string
  level?: string
  args?: DiagValue[]
  gesture?: string
  requestBody?: DiagValue
  session?: DiagSession
  trail?: { at: number; gesture: string; targetPath: string; route: string }[]
}

export type DiagFinding = {
  category: string
  fingerprint: string
}

export type DiagClassified = {
  event: DiagEvent
  found: DiagFinding
}

export interface DiagGroup {
  fingerprint: string
  category: string
  count: number
  firstSeen: number | null
  lastSeen: number | null
  worktrees: Set<string>
  machines: Set<string>
  devices: Set<string>
  sample: DiagEvent
}

export interface DiagReportEntry {
  fingerprint: string
  category: string
  count: number
  firstSeen: number | null
  lastSeen: number | null
  worktrees: string[]
  machines: string[]
  devices: string[]
  sample: DiagEvent
}

export type DiagRecentEntry = {
  at: number
  category: string
  fingerprint: string
  summary: string
  trail?: DiagEvent['trail']
}

export const REDACT_KEYS = new Set([
  'access-token',
  'token',
  'sign',
  'appid',
  'wxpay-appid',
  'login-id',
  'authorization',
  'password',
])

const REDACTED = '<redacted>'
const QUERY_PARAM_RE =
  /([?&](?:access-token|token|sign|appid|wxpay-appid|login-id|password)=)[^&#]*/gi
const BARE_PARAM_RE =
  /\b(?:access-token|token|sign|appid|wxpay-appid|login-id|password)=[^\s&"']+/gi

export function scrubText(text: string): string {
  const head = text.charAt(0)
  if (head === '{' || head === '[') {
    try {
      // SAFETY: JSON.parse returned an object or array (the head check above), both covered by DiagValue.
      return JSON.stringify(redactValue(JSON.parse(text) as DiagValue))
    } catch {}
  }
  return String(text)
    .replace(QUERY_PARAM_RE, `$1${REDACTED}`)
    .replace(BARE_PARAM_RE, (match) => `${match.split('=')[0]}=${REDACTED}`)
}

export function worktreeSlug(cwd: string): string {
  const safe = basename(cwd).replace(/[^a-zA-Z0-9._-]+/g, '-')
  const digest = createHash('sha1').update(cwd).digest('hex').slice(0, 6)
  return `${safe}-${digest}`
}

export function redactValue(value: DiagEvent): DiagEvent
export function redactValue(value: DiagValue): DiagValue
export function redactValue(value: DiagValue): DiagValue {
  if (typeof value === 'string') return scrubText(value)
  if (Array.isArray(value)) return value.map(redactValue)
  if (value !== null && typeof value === 'object') {
    const out: { [key: string]: DiagValue } = {}
    for (const [key, child] of Object.entries(value)) {
      out[key] = REDACT_KEYS.has(key.toLowerCase()) ? REDACTED : redactValue(child)
    }
    return out
  }
  return value
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi
const HEX_RUN_RE = /\b(?:0x)?[0-9a-f]{8,}\b/gi
const QUOTED_RE = /(["'])(?:\\.|(?!\1)[^\\])*?\1/g

export function normalizeMessage(text: string): string {
  return String(text ?? '')
    .replace(QUOTED_RE, '"…"')
    .replace(UUID_RE, '<id>')
    .replace(HEX_RUN_RE, '<id>')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
}

export function firstStackFrame(stack: string | undefined): string {
  if (!stack) return ''
  const lines = String(stack)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  for (const line of lines.slice(1)) {
    if (line.startsWith('at ') || line.startsWith('->')) return line
  }
  return lines[1] ?? ''
}

function statusClass(status: number | undefined): string {
  return `${Math.floor(Number(status) / 100)}xx`
}

function urlPathTemplate(url: string | undefined): string {
  const raw = String(url ?? '')
  try {
    return normalizeMessage(new URL(raw).pathname)
  } catch {
    return normalizeMessage(raw.replace(/[?#].*$/, ''))
  }
}

function argsText(args: DiagValue[] | undefined): string {
  if (!Array.isArray(args)) return ''
  return args.map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg))).join(' ')
}

type DiagRule = {
  category: string | ((event: DiagEvent) => string)
  matches: (event: DiagEvent) => boolean
  parts: (event: DiagEvent) => [string, string]
}

const RULES: DiagRule[] = [
  {
    category: 'native-unknown-action',
    matches: (event) => {
      const errmsg = event.data?.errmsg
      return (
        event.type === 'bridge' &&
        typeof errmsg === 'string' &&
        (errmsg.startsWith('Unknown action') || errmsg.startsWith('Unsupported'))
      )
    },
    parts: (event) => [event.protocol ?? '', event.data?.errmsg ?? ''],
  },
  {
    category: 'js-window-error',
    matches: (event) => event.type === 'error' && event.errorSource === 'window',
    parts: (event) => [event.message ?? '', firstStackFrame(event.stack)],
  },
  {
    category: 'js-unhandled-rejection',
    matches: (event) => event.type === 'error' && event.errorSource === 'unhandledrejection',
    parts: (event) => [event.message ?? '', firstStackFrame(event.stack)],
  },
  {
    category: 'vue-error',
    matches: (event) => event.type === 'error' && event.errorSource === 'vue',
    parts: (event) => [event.message ?? '', firstStackFrame(event.stack)],
  },
  {
    category: (event) => `bridge-errcode:${event.protocol ?? '?'}:${event.data?.errcode ?? '?'}`,
    matches: (event) =>
      event.type === 'bridge' &&
      typeof event.data?.errcode === 'number' &&
      event.data.errcode !== 0,
    parts: (event) => [`errcode ${event.data?.errcode}`, event.data?.errmsg ?? ''],
  },
  {
    category: (event) => `network-status:${statusClass(event.status)}`,
    matches: (event) =>
      event.type === 'network' && typeof event.status === 'number' && event.status >= 400,
    parts: (event) => [`${event.method ?? 'GET'} ${event.status}`, urlPathTemplate(event.url)],
  },
  {
    category: 'console-error',
    matches: (event) => event.type === 'console' && event.level === 'error',
    parts: (event) => [argsText(event.args), ''],
  },
]

export function fingerprint(category: string, message: string, frame: string): string {
  return createHash('sha1')
    .update(`${category}|${normalizeMessage(message)}|${normalizeMessage(frame)}`)
    .digest('hex')
    .slice(0, 12)
}

export function classify(event: DiagEvent): DiagFinding | null {
  for (const rule of RULES) {
    if (!rule.matches(event)) continue
    const category = typeof rule.category === 'function' ? rule.category(event) : rule.category
    const [message, frame] = rule.parts(event)
    return { category, fingerprint: fingerprint(category, message, frame) }
  }
  return null
}

function clientDeviceTag(client: DiagClient | undefined): string | null {
  if (client === null || typeof client !== 'object' || client.platform === undefined) return null
  return `${client.platform}/${client.engineVersion ?? '?'}`
}

export function buildReport(events: DiagEvent[]): DiagGroup[] {
  const groups = new Map<string, DiagGroup>()
  for (const event of events) {
    const found = classify(event)
    if (found === null) continue
    let group = groups.get(found.fingerprint)
    if (group === undefined) {
      group = {
        fingerprint: found.fingerprint,
        category: found.category,
        count: 0,
        firstSeen: null,
        lastSeen: null,
        worktrees: new Set(),
        machines: new Set(),
        devices: new Set(),
        sample: event,
      }
      groups.set(found.fingerprint, group)
    }
    group.count += 1
    const at = typeof event.receivedAt === 'number' ? event.receivedAt : null
    if (at !== null && (group.firstSeen === null || at < group.firstSeen)) group.firstSeen = at
    if (at !== null && (group.lastSeen === null || at > group.lastSeen)) group.lastSeen = at
    group.worktrees.add(event.session?.worktree ?? '(local)')
    group.machines.add(event.session?.host ?? '(unknown)')
    const deviceTag = clientDeviceTag(event.session?.client)
    if (deviceTag !== null) group.devices.add(deviceTag)
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.count - a.count ||
      (a.firstSeen ?? Infinity) - (b.firstSeen ?? Infinity) ||
      a.fingerprint.localeCompare(b.fingerprint),
  )
}

export function digestGroups(groups: DiagGroup[], lastDigestAt: number): DiagGroup[] {
  return groups.filter((group) => group.firstSeen !== null && group.firstSeen > lastDigestAt)
}

function truncate(text: string, limit: number): string {
  const single = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return single.length <= limit ? single : `${single.slice(0, limit)}…`
}

export function summarizeEvent(event: DiagEvent, limit = 80): string {
  const clean = redactValue(event)
  if (clean.type === 'error') {
    return truncate(`${clean.errorSource ?? 'error'}: ${clean.message ?? ''}`, limit)
  }
  if (clean.type === 'bridge') {
    const errcode = typeof clean.data?.errcode === 'number' ? ` errcode ${clean.data.errcode}` : ''
    const errmsg = clean.data?.errmsg === undefined ? '' : ` ${clean.data.errmsg}`
    return truncate(`${clean.direction ?? '?'} ${clean.protocol ?? '?'}${errcode}${errmsg}`, limit)
  }
  if (clean.type === 'network') {
    return truncate(`${clean.method ?? 'GET'} ${clean.status ?? '?'} ${clean.url ?? ''}`, limit)
  }
  if (clean.type === 'console') {
    return truncate(argsText(clean.args), limit)
  }
  return truncate(JSON.stringify(clean), limit)
}

function shortTime(ms: number | null): string {
  if (typeof ms !== 'number') return '-'
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ')
}

export function formatReport(groups: DiagGroup[]): string {
  const header =
    'CATEGORY'.padEnd(30) +
    'COUNT'.padStart(5) +
    '  FIRST SEEN       LAST SEEN        WHERE                          SAMPLE'
  const rows = groups.map((group) => {
    const devices = [...group.devices]
    const base = `${group.worktrees.size}w/${group.machines.size}m ${[...group.worktrees][0] ?? ''}`
    const width = devices.length === 0 ? 30 : 37
    const where = (devices.length === 0 ? base : `${base} ${devices[0]}`)
      .slice(0, width)
      .padEnd(width)
    return (
      group.category.padEnd(30) +
      String(group.count).padStart(5) +
      `  ${shortTime(group.firstSeen).padEnd(17)}${shortTime(group.lastSeen).padEnd(16)} ${where} ${summarizeEvent(group.sample)}`
    )
  })
  return [header, ...rows].join('\n')
}

export function toReportJson(groups: DiagGroup[]): DiagReportEntry[] {
  return groups.map((group) => ({
    fingerprint: group.fingerprint,
    category: group.category,
    count: group.count,
    firstSeen: group.firstSeen,
    lastSeen: group.lastSeen,
    worktrees: [...group.worktrees].sort((a, b) => a.localeCompare(b)),
    machines: [...group.machines].sort((a, b) => a.localeCompare(b)),
    devices: [...group.devices].sort((a, b) => a.localeCompare(b)),
    sample: redactValue(group.sample),
  }))
}

export function renderDetail(events: DiagEvent[]): string {
  return events.map((event) => JSON.stringify(redactValue(event), null, 2)).join('\n---\n')
}

function eventTime(event: DiagEvent): number {
  return typeof event.receivedAt === 'number' ? event.receivedAt : 0
}

export function recentEntries(events: DiagEvent[], limit: number): DiagClassified[] {
  const classified: DiagClassified[] = []
  for (const event of events) {
    const found = classify(event)
    if (found !== null) classified.push({ event, found })
  }
  const sorted = classified.sort((a, b) => eventTime(a.event) - eventTime(b.event))
  return sorted.slice(Math.max(0, sorted.length - limit))
}

export function formatRecent(entries: DiagClassified[]): string {
  if (entries.length === 0) return 'no findings'
  const lines = entries.map((entry) => {
    const at = eventTime(entry.event)
    const time = at === 0 ? '--:--' : new Date(at).toTimeString().slice(0, 5)
    return `${time}  ${entry.found.category.padEnd(30)}  ${entry.found.fingerprint.slice(0, 6)}  ${summarizeEvent(entry.event, 60)}`
  })
  const last = entries[entries.length - 1]
  lines.push(`use --detail ${last.found.fingerprint.slice(0, 6)} for the full event`)
  return lines.join('\n')
}

export function toRecentJson(entries: DiagClassified[]): DiagRecentEntry[] {
  return entries.map((entry) => ({
    at: eventTime(entry.event),
    category: entry.found.category,
    fingerprint: entry.found.fingerprint.slice(0, 6),
    summary: summarizeEvent(entry.event),
    trail: entry.event.trail,
  }))
}
