import { onBridgeReady, type WebviewBridge } from '@vois/webview-bridge'
import type {} from '@vois/webview-bridge/vois'
import { emitBridgeDebugEvent } from 'vite-plugin-vois-webview-debug/bridge'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { mergeDebugFeatureAnswer } from '~/utils/bridge/debug-feature-support'
import { debugUrlPageParams, mergeDebugPageParams } from '~/utils/bridge/debug-page-params'

let bridge: WebviewBridge | undefined
let pending: Promise<WebviewBridge> | undefined

function mirrored(native: WebviewBridge): WebviewBridge {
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
      emitBridgeDebugEvent({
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
      emitBridgeDebugEvent({
        direction: 'receive',
        protocol: args[0],
        data: { error: String(error) },
      })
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
