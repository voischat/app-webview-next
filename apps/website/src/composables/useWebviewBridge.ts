import { onBridgeReady, type WebviewBridge } from '@vois/webview-bridge'
import type {} from '@vois/webview-bridge/vois'
import { emitBridgeDebugEvent, type BridgeDebugEvent } from 'vite-plugin-vois-webview-debug/bridge'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { mergeDebugFeatureAnswer } from '~/bridge/debug-feature-support'
import { debugUrlPageParams, mergeDebugPageParams } from '~/bridge/debug-page-params'

let bridge: WebviewBridge | undefined
let pending: Promise<WebviewBridge> | undefined

export const RECEIVE_REPEAT_COALESCE_MS = 30_000

type ReceiveDebugEvent = Omit<BridgeDebugEvent, 'type'> & { repeatCount?: number }

export function mirrored(
  native: WebviewBridge,
  repeatMs: number = RECEIVE_REPEAT_COALESCE_MS,
): WebviewBridge {
  let pendingEvent: ReceiveDebugEvent | null = null
  let pendingKey: string | null = null
  let pendingCount = 0
  let pendingTimer: ReturnType<typeof setTimeout> | null = null

  const emitReceiveEvent = (event: ReceiveDebugEvent) => {
    emitBridgeDebugEvent(event)
  }

  const emitPendingMerged = () => {
    if (pendingEvent !== null && pendingCount > 1) {
      emitReceiveEvent({ ...pendingEvent, repeatCount: pendingCount })
    }
    pendingCount = 1
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer)
      pendingTimer = null
    }
  }

  const emitReceive = (event: ReceiveDebugEvent) => {
    const key = JSON.stringify([event.protocol, event.data])
    if (pendingKey === key) {
      pendingCount += 1
      if (pendingTimer === null) pendingTimer = setTimeout(emitPendingMerged, repeatMs)
      return
    }
    emitPendingMerged()
    pendingEvent = event
    pendingKey = key
    pendingCount = 1
    emitReceiveEvent({ ...event, repeatCount: 1 })
  }

  window.addEventListener('pagehide', () => {
    emitPendingMerged()
    pendingEvent = null
    pendingKey = null
  })

  const send: WebviewBridge['send'] = (...args) => {
    emitBridgeDebugEvent({ direction: 'send', protocol: args[0], data: args[1] })
    native.send(...args)
  }

  const request: WebviewBridge['request'] = async (...args) => {
    emitBridgeDebugEvent({ direction: 'send', protocol: args[0], data: args[1] })
    try {
      const response = await native.request(...args)
      const answered =
        args[0] === 'get-page-params'
          ? mergeDebugPageParams(
              response,
              args[1],
              debugUrlPageParams(window.location.search, window.location.hash),
            )
          : args[0] === 'get-feature-support'
            ? mergeDebugFeatureAnswer(response)
            : response
      emitReceive({
        direction: 'receive',
        protocol: args[0],
        data: JSON.parse(
          JSON.stringify(answered, (key, value) =>
            key === 'access-token' || key === 'accessToken' || key === 'token'
              ? '[redacted]'
              : value,
          ),
        ),
      })
      // SAFETY: a wrapper cannot restate the caller's generic; this is native's
      // answer with debug URL params laid over `data` for get-page-params and a
      // canned feature map laid over `data` for get-feature-support.
      return answered as never
    } catch (error) {
      emitReceive({ direction: 'receive', protocol: args[0], data: { error: String(error) } })
      throw error
    }
  }

  return { send, request }
}

export function useWebviewBridge(): WebviewBridge | undefined {
  return bridge
}

export function whenWebviewBridge(): Promise<WebviewBridge> {
  pending ??= new Promise<WebviewBridge>((resolve) => {
    onBridgeReady((native) => {
      bridge = isWebviewDebug() ? mirrored(native) : native
      resolve(bridge)
    })
  })
  return pending
}
