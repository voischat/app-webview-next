import { shallowRef, type ShallowRef } from 'vue'

/** The bridge-auth endpoints answer JSON; a static host returns the SPA's HTML. */
let availability: Promise<boolean> | undefined

/**
 * Whether this host serves the bridge-auth endpoints. Account/password sign-in
 * needs a server that can hold the gateway socket, so the login UI follows the
 * host's capability rather than a build-time environment.
 */
export function passwordLoginAvailable(): Promise<boolean> {
  availability ??= fetch('/__vois-bridge/access-token', {
    headers: { accept: 'application/json' },
  })
    .then((response) => response.headers.get('content-type')?.includes('application/json') ?? false)
    .catch(() => false)
  return availability
}

/** The same probe as a reactive flag for templates; `null` while it is running. */
export function usePasswordLoginAvailable(): ShallowRef<boolean | null> {
  const available = shallowRef<boolean | null>(null)
  void passwordLoginAvailable().then((value) => {
    available.value = value
  })
  return available
}
