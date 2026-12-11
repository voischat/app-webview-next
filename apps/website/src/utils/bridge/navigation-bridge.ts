import { isSupportBridge, type BridgeFn } from '@vois/webview-bridge'
import { boolean, number, object, optional, safeParse, string } from 'valibot'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'

const NAVIGATE_TIMEOUT_MS = 5_000

const UNSUPPORTED_ERRMSG = 'Unsupported type: navigate-to'

export type NavigateToFailure = 'unavailable' | 'unsupported' | 'failed' | 'timeout'

export type NavigateToResult = { ok: true } | { ok: false; reason: NavigateToFailure }

export interface NavigateToRequest {
  longitude: number
  latitude: number
  coordType: 'gcj02' | 'wgs84'
  name?: string
  address?: string
}

declare module '@vois/webview-bridge' {
  interface BridgeProtocolMap {
    'navigate-to': BridgeFn<NavigateToRequest, { errcode: number; errmsg: string }>
  }
}

export interface NativeNavigateAnswer {
  errcode?: number
  errmsg?: string
  success?: boolean
  message?: string
}

export interface NavigateBridge {
  request: (type: 'navigate-to', data: NavigateToRequest) => Promise<NativeNavigateAnswer>
}

export interface NativeNavigateSource {
  supported: () => boolean
  whenReady: () => Promise<NavigateBridge | undefined>
}

const answerSchema = object({
  errcode: optional(number()),
  errmsg: optional(string()),
  success: optional(boolean()),
  message: optional(string()),
})

function classifyAnswer(response: NativeNavigateAnswer): NavigateToResult {
  const decoded = safeParse(answerSchema, response)
  if (!decoded.success) return { ok: false, reason: 'failed' }
  const answer = decoded.output
  if (answer.errcode === 0) return { ok: true }
  if (answer.errmsg === UNSUPPORTED_ERRMSG) return { ok: false, reason: 'unsupported' }
  if (answer.errcode === undefined && answer.success === false) {
    return { ok: false, reason: 'unsupported' }
  }
  return { ok: false, reason: 'failed' }
}

async function tryNavigate(
  source: NativeNavigateSource,
  request: NavigateToRequest,
): Promise<NavigateToResult> {
  let native: NavigateBridge | undefined
  try {
    native = await source.whenReady()
  } catch {
    return { ok: false, reason: 'failed' }
  }
  if (!native) return { ok: false, reason: 'unavailable' }

  try {
    return classifyAnswer(await native.request('navigate-to', request))
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

export function createNavigateTo(
  source: NativeNavigateSource,
  timeoutMs: number = NAVIGATE_TIMEOUT_MS,
): (request: NavigateToRequest) => Promise<NavigateToResult> {
  return async (request) => {
    if (!source.supported()) return { ok: false, reason: 'unavailable' }

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        tryNavigate(source, request),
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

const nativeNavigateTo = createNavigateTo({
  supported: isSupportBridge,
  whenReady: whenWebviewBridge,
})

export function navigateTo(request: NavigateToRequest): Promise<NavigateToResult> {
  return nativeNavigateTo(request)
}
