import { isAndroid, isIOS } from '@vois/webview-bridge'
import type { WriteClipboard, WriteClipboardRes } from '@vois/webview-bridge'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { featureSupported } from '~/utils/bridge/feature-bridge'
import { copyText, webviewClipboard } from '~/utils/clipboard'

const NATIVE_CLIPBOARD_TIMEOUT_MS = 1_000

export interface ClipboardBridge {
  request: (type: 'write-clipboard', data: WriteClipboard) => Promise<WriteClipboardRes>
}

export interface NativeClipboardSource {
  supported: () => boolean
  whenReady: () => Promise<ClipboardBridge | undefined>
}

export function createNativeClipboard(
  source: NativeClipboardSource,
  timeoutMs: number = NATIVE_CLIPBOARD_TIMEOUT_MS,
): (text: string) => Promise<boolean> {
  return async (text) => {
    if (!source.supported()) return false

    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const native = await Promise.race([
        source.whenReady(),
        new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), timeoutMs)
        }),
      ])
      if (!native) return false
      const response = await native.request('write-clipboard', { text })
      return response.errcode === 0
    } catch {
      return false
    } finally {
      clearTimeout(timer)
    }
  }
}

const nativeWrite = createNativeClipboard({
  supported: () => (isAndroid() || isIOS()) && featureSupported('write-clipboard') === true,
  whenReady: whenWebviewBridge,
})

export function copyToClipboard(text: string): Promise<boolean> {
  return copyText(text, webviewClipboard(nativeWrite))
}
