// @env browser

import { isSupportBridge, type BridgeFn } from '@vois/webview-bridge'
import { boolean, number, object, optional, safeParse, string } from 'valibot'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'

/**
 * Opens a chat session from H5, the same entry native's own device page uses
 * (`SubHardwareActivity` → `Router#openChatActivity(Context, sessionKey)`).
 *
 * Provenance: Android 5.1.0 (code 510, build 11281516). Session keys are built
 * as `type + "_" + id` (`SessionKeyBuilder#getSessionKey`), and the id is a
 * 64-bit long there, which is why the wire carries it as a string: JavaScript
 * numbers lose precision past 2^53.
 *
 * That build's `com.voistech.chat.ui.web.bridge.BridgeType` has no
 * `open-session`, so the protocol is new and native has to implement it. An
 * App without the type answers `errcode: -1 "Unsupported type: open-session"`;
 * the answer is the capability, so no version check.
 */

/** Native's session types (`com.voistech.common.VIMConstants`); the value is the wire value. */
export const SESSION_TYPES = {
  single: 1,
  group: 2,
  service: 8,
  corpSingle: 17,
  corpGroup: 18,
  corpGroupTmp: 19,
  corpDept: 20,
} as const

export type SessionType = (typeof SESSION_TYPES)[keyof typeof SESSION_TYPES]

export type OpenSessionFailure = 'unavailable' | 'unsupported' | 'failed' | 'timeout'

export type OpenSessionResult = { ok: true } | { ok: false; reason: OpenSessionFailure }

export interface OpenSessionRequest {
  'session-id': string
  'session-type': SessionType
}

export interface OpenSessionResponse {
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

/** Native stays silent only when the bridge never arrives or the page is torn down mid-call. */
const OPEN_SESSION_TIMEOUT_MS = 10_000

/** What a build that dispatches no handler for the type answers. */
const UNSUPPORTED_ERRMSG = 'Unsupported type: open-session'

/** The only part of the ready bridge an open-session call needs. */
export interface SessionBridge {
  request: (type: 'open-session', data: OpenSessionRequest) => Promise<NativeSessionAnswer>
}

/**
 * The answer shapes the App has used. Android and current iOS answer the
 * protocol envelope; iOS 5.0.6 answers an unknown action with
 * `{ success: false, message }` instead. Every field is optional because a
 * build that does not know the type can omit either half.
 */
export interface NativeSessionAnswer {
  errcode?: number
  errmsg?: string
  success?: boolean
  message?: string
}

/** What `createOpenSession` needs, injected so every answer is testable. */
export interface NativeSessionSource {
  supported: () => boolean
  whenReady: () => Promise<SessionBridge | undefined>
}

/**
 * Native's answer is untyped until parsed. Android and current iOS use the
 * `errcode` envelope; iOS 5.0.6 answers an unknown action with
 * `{ success: false, message: "Unknown action" }` instead. Both shapes mean the
 * same thing here: the build cannot open a session.
 */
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

/**
 * One deadline around the whole attempt: the wait for a bridge and the wait for
 * its answer are one user gesture, and either half alone can hang.
 */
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
  /**
   * `isSupportBridge()`, not the UA: the debug server's bridge must receive the
   * request so the capture records the payload and the CTA stays exercisable in
   * a browser. Its synthetic success opens nothing, but no user-visible effect
   * is misreported, so the debug bridge is acceptable here.
   */
  supported: isSupportBridge,
  whenReady: whenWebviewBridge,
})

/** Starts a one-to-one chat with `target`; every failure is in the result, never thrown. */
export function openSession(target: SessionTarget): Promise<OpenSessionResult> {
  return nativeOpenSession(target)
}
