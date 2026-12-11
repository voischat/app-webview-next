import * as v from 'valibot'
import type { DebugCredentials } from './config.ts'
import { decodeField, parseJson } from './json.ts'

export interface DebugServerStatus {
  port: number
  count: number
  sizeBytes: number
  sessionStartedAt: number
  now: number
}

export interface DebugSession {
  token: string
  userId?: number
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

const StatusSchema = v.object({
  count: v.number(),
  sizeBytes: v.number(),
  sessionStartedAt: v.number(),
  now: v.number(),
})

const SessionSchema = v.object({
  token: v.pipe(v.string(), v.minLength(1)),
  userId: v.optional(v.number()),
})

const ErrorSchema = v.object({ error: v.string() })

const PROBE_TIMEOUT_MS = 2000

const SESSION_TIMEOUT_MS = 20_000

function serverUrl(port: number, path: string): string {
  return `http://127.0.0.1:${port}${path}`
}

function serverError(status: number, body: string): string {
  const decoded = decodeField(ErrorSchema, parseJson(body))
  const message = decoded?.error
  return message !== undefined && message !== '' ? message : `HTTP ${status}`
}

export async function probeDebugServer(
  port: number,
  fetchImpl: FetchLike = fetch,
): Promise<DebugServerStatus | null> {
  try {
    const response = await fetchImpl(serverUrl(port, '/__debug/status'), {
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const status = decodeField(StatusSchema, parseJson(await response.text()))
    return status === undefined ? null : { port, ...status }
  } catch {
    return null
  }
}

export async function readDebugSession(
  port: number,
  fetchImpl: FetchLike = fetch,
): Promise<DebugSession> {
  const response = await fetchImpl(serverUrl(port, '/__vois-bridge/access-token'), {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(serverError(response.status, body))
  const session = decodeField(SessionSchema, parseJson(body))
  if (session === undefined) throw new Error(`token endpoint answer is malformed`)
  return session
}

export async function loginDebugAccount(
  port: number,
  credentials: DebugCredentials,
  fetchImpl: FetchLike = fetch,
): Promise<DebugSession> {
  const response = await fetchImpl(serverUrl(port, '/__vois-bridge/login'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials),
    signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(serverError(response.status, body))
  const session = decodeField(SessionSchema, parseJson(body))
  if (session === undefined) throw new Error(`login answer is malformed`)
  return session
}
