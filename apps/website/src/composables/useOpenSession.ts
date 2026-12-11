import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToast } from '~/composables/useToast'
import { useWebviewBridge } from '~/composables/useWebviewBridge'
import { featureSupported, probeFeatureSupport } from '~/utils/bridge/feature-bridge'
import {
  openSession,
  type OpenSessionFailure,
  type SessionTarget,
} from '~/utils/bridge/session-bridge'

const OPEN_SESSION_ERROR_KEYS = {
  unavailable: 'device.startChatUnavailable',
  unsupported: 'device.startChatUnsupported',
  failed: 'device.startChatFailed',
  timeout: 'device.startChatTimeout',
} satisfies Record<OpenSessionFailure, string>

export function useOpenSession() {
  const { t } = useI18n({ useScope: 'global' })
  const { showToast } = useToast()
  const opening = shallowRef(false)

  void probeFeatureSupport()

  async function start(target: SessionTarget): Promise<void> {
    if (opening.value) return
    if (featureSupported('open-session') === false) {
      showToast(t('device.startChatUnsupported'), { type: 'error' })
      return
    }
    opening.value = true
    try {
      const result = await openSession(target)
      if (result.ok) useWebviewBridge()?.send('close-page')
      else showToast(t(OPEN_SESSION_ERROR_KEYS[result.reason]), { type: 'error' })
    } finally {
      opening.value = false
    }
  }

  return { opening, start }
}
