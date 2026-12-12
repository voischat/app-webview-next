import { parseClientInfo, type DiagClientInfo } from './client-info.mjs'
import { scrubText } from './redact.mjs'

const MAX_EVENTS = 20
const FLUSH_THRESHOLD = 5
const FLUSH_INTERVAL_MS = 15000
const STACK_LIMIT = 1500
const DEFAULT_SAMPLE = 0.1

type DiagErrorSource = 'window' | 'unhandledrejection' | 'vue' | 'dropped'

interface DiagEvent {
  type: 'error'
  errorSource: DiagErrorSource
  message: string
  stack: string
  route: string
  ts: number
  app: string
  client: DiagClientInfo
}

interface DiagEnvelope {
  app: string
  events: DiagEvent[]
}

declare global {
  interface Window {
    __voisProdDiagEmit?: (err: Error | string) => void
  }
}

let installed = false
let endpoint = ''
let appVersion = ''
let client: DiagClientInfo = { platform: 'unknown' }
let queue: DiagEvent[] = []
let droppedCount = 0
let lastFlushAt = 0
let flushTimer: ReturnType<typeof setTimeout> | undefined

function resolveEndpoint(): string | undefined {
  if (!import.meta.env.PROD) return undefined
  const configured = import.meta.env.VITE_DIAG_ENDPOINT
  if (!configured?.startsWith('https://')) return undefined
  return configured
}

function readSample(): number {
  const raw = Number(import.meta.env.VITE_DIAG_SAMPLE)
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : DEFAULT_SAMPLE
}

function currentRoute(): string {
  return scrubText(window.location.hash.slice(1) || '/')
}

function makeEvent(errorSource: DiagErrorSource, err: Error | string): DiagEvent {
  const message = err instanceof Error ? err.message : err
  const stack = err instanceof Error ? (err.stack ?? '') : ''
  return {
    type: 'error',
    errorSource,
    message: scrubText(message),
    stack: scrubText(stack).slice(0, STACK_LIMIT),
    route: currentRoute(),
    ts: Date.now(),
    app: appVersion,
    client,
  }
}

function send(envelope: string): void {
  const blob = new Blob([envelope], { type: 'application/json' })
  if (navigator.sendBeacon?.(endpoint, blob)) return
  void fetch(endpoint, { method: 'POST', keepalive: true, body: blob }).catch(() => {})
}

function flush(): void {
  if (flushTimer !== undefined) {
    clearTimeout(flushTimer)
    flushTimer = undefined
  }
  if (queue.length === 0) return
  const events = queue
  queue = []
  lastFlushAt = Date.now()
  if (droppedCount > 0) {
    events.push(makeEvent('dropped', `${droppedCount} events dropped by the client cap`))
    droppedCount = 0
  }
  send(JSON.stringify({ app: appVersion, events } satisfies DiagEnvelope))
}

function scheduleFlush(): void {
  if (flushTimer !== undefined) return
  flushTimer = setTimeout(flush, FLUSH_INTERVAL_MS)
}

function accept(errorSource: DiagErrorSource, err: Error | string): void {
  if (queue.length >= MAX_EVENTS) {
    droppedCount += 1
    return
  }
  queue.push(makeEvent(errorSource, err))
  if (queue.length >= FLUSH_THRESHOLD && Date.now() - lastFlushAt >= FLUSH_INTERVAL_MS) {
    flush()
    return
  }
  scheduleFlush()
}

export function emitProdDiagError(err: Error | string): void {
  if (!installed) return
  accept('vue', err)
}

export function installDiagBeacon(): void {
  if (installed) return
  const resolved = resolveEndpoint()
  if (resolved === undefined) return
  if (Math.random() >= readSample()) return
  installed = true
  endpoint = resolved
  appVersion = import.meta.env.APP_VERSION
  client = parseClientInfo(window.navigator.userAgent)
  window.onerror = (message, _source, _line, _column, error) => {
    accept('window', error ?? (message instanceof Event ? '' : message))
  }
  window.addEventListener('unhandledrejection', (event) => {
    accept(
      'unhandledrejection',
      event.reason instanceof Error ? event.reason : String(event.reason),
    )
  })
  window.addEventListener('pagehide', flush)
  window.__voisProdDiagEmit = emitProdDiagError
}
