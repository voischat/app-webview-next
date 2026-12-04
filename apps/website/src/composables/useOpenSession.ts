import { shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToast } from '~/composables/useToast'
import {
  openSession,
  type OpenSessionFailure,
  type SessionTarget,
} from '~/utils/bridge/session-bridge'

/** One message per failure reason; shared by every open-session entry point. */
const OPEN_SESSION_ERROR_KEYS = {
  unavailable: 'device.startChatUnavailable',
  unsupported: 'device.startChatUnsupported',
  failed: 'device.startChatFailed',
  timeout: 'device.startChatTimeout',
} satisfies Record<OpenSessionFailure, string>

/**
 * Opens a native chat session and reports every failure as a toast. The
 * protocol is a request, so the caller gets one result and never a rejection.
 */
export function useOpenSession() {
  const { t } = useI18n({ useScope: 'global' })
  const { showToast } = useToast()
  const opening = shallowRef(false)

  async function start(target: SessionTarget): Promise<void> {
    if (opening.value) return
    opening.value = true
    try {
      const result = await openSession(target)
      if (!result.ok) showToast(t(OPEN_SESSION_ERROR_KEYS[result.reason]), { type: 'error' })
    } finally {
      opening.value = false
    }
  }

  return { opening, start }
}
