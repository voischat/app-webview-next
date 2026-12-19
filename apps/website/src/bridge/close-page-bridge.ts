import { useWebviewBridge } from '~/composables/useWebviewBridge'
import { AppBridgeError } from './errors'

export function closePage(): void {
  useWebviewBridge()?.send('close-page')
}

export function isClosableBridgeError(error: Error | null | undefined): boolean {
  return error instanceof AppBridgeError && error.code !== 'BRIDGE_UNAVAILABLE'
}
