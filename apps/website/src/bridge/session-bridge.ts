import { isSupportBridge, type BridgeFn } from '@vois/webview-bridge'
import { boolean, number, object, optional, safeParse, string } from 'valibot'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'

export const SESSION_TYPES = {
  single: 1,
  group: 2,
  service: 8,
  corpSingle: 17,
  corpGroup: 18,
  corpGroupTmp: 19,
  corpDept: 20,
} as const

type SessionType = (typeof SESSION_TYPES)[keyof typeof SESSION_TYPES]

export type OpenSessionFailure = 'unavailable' | 'unsupported' | 'failed' | 'timeout'

export type OpenSessionResult = { ok: true } | { ok: false; reason: OpenSessionFailure }

interface OpenSessionRequest {
  'session-id': string
  'session-type': SessionType
}

interface OpenSessionResponse {
  errcode: number
  errmsg: string
}

export interface SessionTarget {
  id: number | string
  type: SessionType
}

declare module '@vois/webview-bridge' {
  interface BridgeProtocolMap {
    'open-session': BridgeFn<OpenSessionRequest, OpenSessionResponse>
  }
}

const OPEN_SESSION_TIMEOUT_MS = 10_000

const UNSUPPORTED_ERRMSG = 'Unsupported type: open-session'

export interface SessionBridge {
  request: (type: 'open-session', data: OpenSessionRequest) => Promise<NativeSessionAnswer>
}

export interface NativeSessionAnswer {
  errcode?: number
  errmsg?: string
  success?: boolean
  message?: string
}

export interface NativeSessionSource {
  supported: () => boolean
  whenReady: () => Promise<SessionBridge | undefined>
}

const responseSchema = object({
  errcode: optional(number()),
  errmsg: optional(string()),
  success: optional(boolean()),
  message: optional(string()),
})

function classifyAnswer(response: NativeSessionAnswer): OpenSessionResult {
  const decoded = safeParse(responseSchema, response)
  if (!decoded.success) return { ok: false, reason: 'failed' }
  const answer = decoded.output
  if (answer.errcode === undefined) {
    return { ok: false, reason: answer.success === false ? 'unsupported' : 'failed' }
  }
  if (answer.errmsg === undefined) return { ok: false, reason: 'failed' }
  if (answer.errcode === 0) return { ok: true }
  if (answer.errmsg === UNSUPPORTED_ERRMSG) return { ok: false, reason: 'unsupported' }
  return { ok: false, reason: 'failed' }
}

async function tryOpenSession(
  source: NativeSessionSource,
  target: SessionTarget,
): Promise<OpenSessionResult> {
  let native: SessionBridge | undefined
  try {
    native = await source.whenReady()
  } catch {
    return { ok: false, reason: 'failed' }
  }
  if (!native) return { ok: false, reason: 'unavailable' }

  try {
    const response = await native.request('open-session', {
      'session-id': String(target.id),
      'session-type': target.type,
    })
    return classifyAnswer(response)
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

export function createOpenSession(
  source: NativeSessionSource,
  timeoutMs: number = OPEN_SESSION_TIMEOUT_MS,
): (target: SessionTarget) => Promise<OpenSessionResult> {
  return async (target) => {
    if (!source.supported()) return { ok: false, reason: 'unavailable' }

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        tryOpenSession(source, target),
        new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), timeoutMs)
        }),
      ])
      return result ?? { ok: false, reason: 'timeout' }
    } finally {
      clearTimeout(timer)
    }
  }
}

const nativeOpenSession = createOpenSession({
  supported: isSupportBridge,
  whenReady: whenWebviewBridge,
})

export function openSession(target: SessionTarget): Promise<OpenSessionResult> {
  return nativeOpenSession(target)
}
