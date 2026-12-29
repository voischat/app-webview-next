import { shallowRef, type ShallowRef } from 'vue'
import { isWebviewDebug } from '~/composables/useWebviewDebug'

let probe: Promise<boolean> | undefined

export function passwordLoginAvailable(): Promise<boolean> {
  if (import.meta.env.DEV || isWebviewDebug()) return Promise.resolve(true)
  probe ??= fetch('/__vois-bridge/access-token', { headers: { accept: 'application/json' } })
    .then((response) => response.headers.get('content-type')?.includes('application/json') ?? false)
    .catch(() => false)
  return probe
}

export function usePasswordLoginAvailable(): ShallowRef<boolean | null> {
  const available = shallowRef<boolean | null>(null)
  void passwordLoginAvailable().then((value) => {
    available.value = value
  })
  return available
}
