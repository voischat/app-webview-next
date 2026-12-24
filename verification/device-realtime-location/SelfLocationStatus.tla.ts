// TLA-ts model of apps/website/src/composables/useSelfLocationStatus.ts's
// canRetry at commit 2e8bdfa plus the denied/error retry fix, over the status
// machine of apps/website/src/composables/useRealtimeLocation.ts (read-only
// for this slice; its transitions are modeled from the source at the cited
// lines).
//
// 'unsupported' and the no-source path are left out (they are constant
// endpoints and cannot produce a fix). The begin() retry chain collapses to a
// single startFail step: intermediate 'starting' states of a retry loop do not
// change the end state of the property checked here. point collapses to
// "has a fix or not", which is all canRetry reads.

let status: 'idle' | 'starting' | 'tracking' | 'denied' | 'error' = 'idle'
let point: 0 | 1 = 0 // realtime.point: 0 = none, 1 = a fix was obtained
let visible: boolean = true // document visibility drives stop()/start()

// useRealtimeLocation.ts:368-374 — hidden → stop(); stop() sets status to
// 'idle' and does NOT clear point (:360-366).
export const hide = () => {
  if (!visible) return
  visible = false
  if (status === 'starting' || status === 'tracking') status = 'idle'
}

// useRealtimeLocation.ts:368-374 — visible → start() only when not running and
// not denied/unsupported. running is true exactly while status is
// 'starting'/'tracking'.
export const show = () => {
  if (visible) return
  visible = true
  if (status === 'starting' || status === 'tracking' || status === 'denied') return
  status = 'starting' // start() → begin() (:236-241, :353-357)
}

export const startOk = () => {
  if (status !== 'starting') return
  status = 'tracking' // :342-349 start success
}

export const startDenied = () => {
  if (status !== 'starting') return
  status = 'denied' // :316-321 permission denied on start
}

export const startFail = () => {
  if (status !== 'starting') return
  status = 'error' // :334-338 retries exhausted or start timeout
}

export const pollFix = () => {
  if (status !== 'tracking') return
  point = 1 // :286-288 a fix arrives
}

// useRealtimeLocation.ts:280-285 — the poll gets permission denied; the fix
// obtained earlier is left in place.
export const pollDenied = () => {
  if (status !== 'tracking') return
  status = 'denied'
}

// useRealtimeLocation.ts:288-290 — the poll gets a non-denied error and the
// begin() retry chain (with intermediate 'starting' states) exhausts to
// 'error' (:334-338); the fix obtained earlier is left in place.
export const pollFail = () => {
  if (status !== 'tracking') return
  status = 'error'
}

// DeviceMapPage.vue:577 renders the retry button only when
// canRetryRealtime = canRetry, and its @click is selfStatus.restart
// (useSelfLocationStatus.ts:49-52 = stop() + start()).
// Fixed canRetry: denied and error stay retryable even when an earlier fix is
// retained, so the 点此重试 / 点击重试 titles always have a button.
const canRetry = () =>
  status !== 'starting' && (point === 0 || status === 'denied' || status === 'error')

export const restart = () => {
  if (!canRetry()) return
  status = 'starting'
}

// Every denied or error state offers retry, whatever point it retains.
export const failureStatesOfferRetry = () =>
  (status !== 'denied' && status !== 'error') || canRetry()
