// TLA-ts model of apps/website/src/composables/useDeviceRealtimeLocation.ts
// at commit 2e8bdfa plus the refresh() device guard fix, including the
// @pinia/colada 2.0.3 semantics the
// composable leans on (apps/website/node_modules/@pinia/colada/dist/index.mjs).
//
// Devices are 1 | 2. Fix payloads collapse to ownership because every query
// entry holds data of its own key only: colada's `state` computed
// (index.mjs:681-685) always reads the current key's entry, and refetch runs
// write the entry they were started on. So:
//   qData  0 = no fix, 1 = the current device's fix
//   lastFix 0 = none, 1 = belongs to the current device, 2 = belongs to
//           another device (the bug state)
//   cacheN 0 = entry never resolved, 1 = success with a fix, 2 = success with
//           null, 3 = last run errored (data dropped; see README)
//   *_Rf / fb* 0 = no flight, 1|2 = the device the flight belongs to
//
// A Vue watcher only re-runs when one of its deps changed, and Vue flushes it
// before the next macrotask event, so `watchApply()` is folded into the end of
// every action that can touch its deps (deviceId, status, data, fallbackFix).
// Extra runs are no-ops: the fix assignment is idempotent and the fallback
// start is deduped by fallbackDev.

let curDev: 1 | 2 = 1 // deviceId ref, consumers pass route.params.id
let knownDev: 1 | 2 = 1 // knownDeviceId, useDeviceRealtimeLocation.ts:25
let qStatus: 'pending' | 'success' | 'error' = 'pending' // current entry state.status
let qData: 0 | 1 = 0 // current entry state.data
let cache: { 1: 0 | 1 | 2 | 3; 2: 0 | 1 | 2 | 3 } = { 1: 0, 2: 0 } // per-key entry state
let autoRf: 0 | 1 = 1 // auto-fetch run in flight for the current key
let pollRf: 0 | 1 | 2 = 0 // refetch run started by the poll tick / visibility resume
let refreshRf: 0 | 1 | 2 = 0 // refetch run started by refresh()
let fbWatch: 0 | 1 | 2 = 0 // getRecentTrackPoint in flight, started by the watcher
let fbRefresh: 0 | 1 | 2 = 0 // getRecentTrackPoint in flight, started by refresh()
let fallbackFix: 0 | 1 = 0 // fallbackFix ref, :21
let fallbackDev: 0 | 1 = 0 // fallbackDeviceId, :22 (0 = none, 1 = the current device)
let lastFix: 0 | 1 | 2 = 0 // lastFix ref ownership, :24
let visible: boolean = true // document visibility; the poll interval runs iff visible
let fallbackWhileFine: boolean = false // latch: a fallback started while the current entry was not in error

function encodeCache(status: 'pending' | 'success' | 'error', data: 0 | 1): 0 | 1 | 2 | 3 {
  if (status === 'pending') return 0
  if (status === 'error') return 3
  return data === 1 ? 1 : 2
}

// The body of the watch(...) callback, useDeviceRealtimeLocation.ts:27-48.
function watchApply(): void {
  // :30-36 — the device changed: drop the old device's fix and fallback state
  if (curDev !== knownDev) {
    knownDev = curDev
    fallbackDev = 0
    fallbackFix = 0
    lastFix = qData === 1 ? 1 : 0
    return
  }
  // :37-38 — the realtime fix wins; while the route is down, the fallback fix
  const fix = qData === 1 ? 1 : qStatus === 'error' ? fallbackFix : 0
  if (fix === 1) lastFix = 1
  // :39-45 — start the fallback at most once per device visit, only on error
  if (qStatus !== 'error' || fallbackDev === 1) return
  fallbackDev = 1
  if (qStatus !== 'error') fallbackWhileFine = true // unreachable; documents the :39 gate
  fbWatch = curDev
}

// deviceId changes under a mounted instance (route.params.id is reactive and
// vue-router reuses the component on a param-only change).
export const setDevice = (d: 1 | 2) => {
  if (d === curDev) return
  // colada keeps one entry per key; the old entry keeps its last state
  cache[curDev] = encodeCache(qStatus, qData)
  curDev = d
  // the new entry's live state is seeded from its cache. colada's watchEntry
  // refetches unless the entry is a fresh success (index.mjs:729-735, 430-433,
  // staleTime 5s at :90) — modeled as: fresh success = no auto-fetch.
  qStatus = cache[d] === 0 ? 'pending' : cache[d] === 3 ? 'error' : 'success'
  qData = cache[d] === 1 ? 1 : 0
  autoRf = cache[d] === 0 || cache[d] === 3 ? 1 : 0
  watchApply()
}

// The auto-fetch run for the current key resolves (Promise resolution of the
// initial fetch or the fetch started on key change).
export const realtimeOk = (f: 0 | 1) => {
  if (autoRf === 0) return
  autoRf = 0
  qStatus = 'success'
  qData = f
  cache[curDev] = f === 1 ? 1 : 2
  watchApply()
}

export const realtimeErr = () => {
  if (autoRf === 0) return
  autoRf = 0
  qStatus = 'error' // colada preserves data on error (index.mjs:464-468)
  cache[curDev] = 3
  watchApply()
}

// useDeviceRealtimeLocation.ts:68 — a poll tick fires while visible.
export const poll = () => {
  if (!visible) return // :74-76 pause() while hidden
  // each tick calls refetch(); colada's fetch aborts the entry's pending run
  // and replaces it (index.mjs:443-447), so the latest run wins
  if (autoRf === 1) autoRf = 0
  pollRf = curDev
}

export const pollOk = (f: 0 | 1) => {
  if (pollRf === 0) return
  const key = pollRf
  pollRf = 0
  cache[key] = f === 1 ? 1 : 2 // the run's own entry always updates (index.mjs:456-461)
  if (key !== curDev) return // a previous device's run never touches the current entry
  qStatus = 'success'
  qData = f
  watchApply()
}

export const pollErr = () => {
  if (pollRf === 0) return
  const key = pollRf
  pollRf = 0
  cache[key] = 3
  if (key !== curDev) return
  qStatus = 'error'
  watchApply()
}

// useDeviceRealtimeLocation.ts:50-51 — refresh() refetches the entry it was
// called on; colada aborts and replaces any pending run on that entry.
export const refresh = () => {
  if (autoRf === 1) autoRf = 0
  if (pollRf === curDev) pollRf = 0
  refreshRf = curDev
}

export const refreshOk = (f: 0 | 1) => {
  if (refreshRf === 0) return
  const key = refreshRf
  refreshRf = 0
  cache[key] = f === 1 ? 1 : 2
  if (key !== curDev) {
    // fixed refresh(): the awaited refetch is discarded when the device changed
    return
  }
  qStatus = 'success'
  qData = f
  if (f === 1) lastFix = 1
  watchApply()
}

export const refreshErr = () => {
  if (refreshRf === 0) return
  const key = refreshRf
  refreshRf = 0
  if (key !== curDev) {
    cache[key] = 3
    return // fixed refresh(): stale error result discarded when the device changed
  }
  qStatus = 'error'
  cache[curDev] = 3
  if (qData === 1) lastFix = 1
  if (qStatus !== 'error') fallbackWhileFine = true // unreachable; documents the :54 gate
  fbRefresh = curDev // :54-56 — no fallbackDeviceId write on this path
  watchApply()
}

// The watcher-started fallback resolves (:41-44): only the matching device writes.
export const fallbackOk = (p: 0 | 1) => {
  if (fbWatch === 0) return
  const dev = fbWatch
  fbWatch = 0
  if (dev !== curDev) return // :43 guard — stale responses are ignored
  fallbackFix = p // :44
  watchApply() // fallbackFix is a watched dep (line 28)
}

export const fallbackErr = () => {
  if (fbWatch === 0) return
  fbWatch = 0 // :45 catch(() => {})
}

// The refresh-started fallback resolves (:56-60).
export const refreshFallbackOk = (p: 0 | 1) => {
  if (fbRefresh === 0) return
  const dev = fbRefresh
  fbRefresh = 0
  if (dev !== curDev) return // :57 guard
  fallbackFix = p // :58
  if (p === 1) lastFix = 1 // :59
  watchApply()
}

export const refreshFallbackErr = () => {
  if (fbRefresh === 0) return
  fbRefresh = 0 // :61 catch {}
}

// :71-76 — the page went hidden: pause the poll interval.
export const hide = () => {
  if (!visible) return
  visible = false
}

// :77-79 — visible again: resume and refetch at once.
export const show = () => {
  if (visible) return
  visible = true
  if (autoRf === 1) autoRf = 0
  if (pollRf === curDev) pollRf = 0
  pollRf = curDev
}

// lastFix is rendered as the device marker (DeviceMapPage.vue:74, track.vue:60)
// and the watcher reset (:30-36) exists to keep it device-correct.
export const noCrossDeviceLastFix = () => lastFix !== 2

// Both fallback starters gate on the current entry showing an error (:39 and
// :54 through colada's errorCatcher). The latch trips if a model mutation
// removes either gate.
export const noFallbackWhileFine = () => !fallbackWhileFine
