// ---------------------------------------------------------------------------
// FeatureProbe — a model of apps/website/src/bridge/feature-bridge.ts at
// commit 2e8bdfa (createFeatureSupport core.ts:126-177, the module singleton
// feature-bridge.ts:179-195, setFeatureOverride/setSimulatedFeatureOverrides
// feature-bridge.ts:96-111) plus the open-session tap in
// apps/website/src/composables/useOpenSession.ts:15-39.
//
// Split points mirror the code's awaits:
// - probe() starts run() synchronously (feature-bridge.ts:168-170): the
//   unsupported-bridge branch fills synchronously; otherwise the run waits on
//   `Promise.race([queryFeatures, timer])` (feature-bridge.ts:146-153), whose
//   two resolvers (the bridge answer and the timeout) are separate actions.
// - queryFeatures is split into whenReady (bridgeReady) and the request
//   result (answerArrives/answerBad), because the code awaits both.
// - The tap (tapOpen) is split from the openSession result (openResolves)
//   because useOpenSession awaits openSession (useOpenSession.ts:30).
//
// Abstractions (documented in the README):
// - The answer is reduced to the two catalog keys the properties care about
//   (`open-session` consumed by useOpenSession, `navigate-to` as a second
//   key); `get-feature-support` behaves identically to `navigate-to`.
// - probe() is once-per-lifetime: the real `pending ??= run()` never clears
//   `pending`, so later probes return the settled promise without re-running
//   (feature-bridge.ts:168-170, exercised by the test "asks once however
//   often the page probes").
// - setSimulatedFeatureOverrides and mergeDebugFeatureAnswer are out of this
//   model (see README).
// ---------------------------------------------------------------------------

let mode: 'none' | 'native' | 'simulated' = 'none' // detectFeatureMode, frozen at creation (feature-bridge.ts:130)
let probed = false        // `pending ??= run()` — the lock is never released (feature-bridge.ts:169)
let phase: 'idle' | 'waiting-bridge' | 'waiting-answer' | 'settled' = 'idle'
let bridgeSupported = false // isSupportBridge() — constant per environment
let wireSet = false       // wireResult !== undefined (feature-bridge.ts:135,155)
let wireOpen = false      // answer['open-session']
let wireNav = false       // answer['navigate-to']
let stOpen: true | false | 'unknown' = 'unknown' // supported('open-session') (feature-bridge.ts:172)
let stNav: true | false | 'unknown' = 'unknown'
let ovOpen: 'absent' | 'true' | 'false' = 'absent' // simulatedOverrides['open-session'], string-encoded
let ovNav: 'absent' | 'true' | 'false' = 'absent'

// useOpenSession state (useOpenSession.ts:18,22-36)
let opening = false
let taps = 0              // taps that set opening
let completions = 0       // openSession resolutions applied
let unsupportedToasts = 0 // t('device.startChatUnsupported') (useOpenSession.ts:25)
let otherToasts = 0       // failure toasts: unavailable/failed/timeout (useOpenSession.ts:32)
let closes = 0            // send('close-page') (useOpenSession.ts:31)

// fillSimulated (feature-bridge.ts:137-139) — helper, non-exported.
const applySimulated = () => {
  if (mode !== 'simulated') return
  const baseOpen = wireSet ? wireOpen : true // wireResult ?? allGrantedState()
  const baseNav = wireSet ? wireNav : true
  stOpen = ovOpen === 'absent' ? baseOpen : ovOpen === 'true'
  stNav = ovNav === 'absent' ? baseNav : ovNav === 'true'
}

// createFeatureSupport (feature-bridge.ts:126-133). The environment triple is
// (native UA, debug webview script present, feature simulation enabled).
export const createSupport = (envNative: false | true, dbg: false | true, sim: false | true) => {
  if (mode !== 'none') return // the singleton is created once (feature-bridge.ts:182)
  mode = envNative ? (dbg && sim ? 'simulated' : 'native') : 'simulated' // detectFeatureMode (feature-bridge.ts:73-78)
  bridgeSupported = envNative // isSupportBridge follows the native UA
  if (mode === 'simulated') {
    applySimulated() // initial state = withSimulatedOverrides(allGrantedState()) (feature-bridge.ts:131-133)
  } else {
    stOpen = 'unknown' // state starts {} → supported() = 'unknown' (feature-bridge.ts:131-133,172)
    stNav = 'unknown'
  }
}

// support.probe / probeFeatureSupport (feature-bridge.ts:168-170,189).
export const probe = () => {
  if (mode === 'none') return
  if (probed) return // pending stays resolved forever: later probes are no-ops
  probed = true
  if (!bridgeSupported) {
    // run() without a supported bridge: fillSimulated synchronously (feature-bridge.ts:142-145)
    applySimulated()
    phase = 'settled'
    return
  }
  phase = 'waiting-bridge' // awaiting Promise.race([queryFeatures, timer]) (feature-bridge.ts:146-153)
}

// source.whenReady() resolved with a bridge (feature-bridge.ts:113-118).
export const bridgeReady = () => {
  if (phase !== 'waiting-bridge') return
  phase = 'waiting-answer'
}

// The request resolved with a valid feature map (feature-bridge.ts:116-123,154-156).
// o/n are the answer's open-session/navigate-to booleans.
export const answerArrives = (o: false | true, n: false | true) => {
  if (phase !== 'waiting-answer') return
  wireSet = true
  wireOpen = o
  wireNav = n
  if (mode === 'simulated') {
    // withSimulatedOverrides(result) (feature-bridge.ts:156)
    stOpen = ovOpen === 'absent' ? o : ovOpen === 'true'
    stNav = ovNav === 'absent' ? n : ovNav === 'true'
  } else {
    stOpen = o // state.value = result in native mode (feature-bridge.ts:156)
    stNav = n
  }
  phase = 'settled'
}

// The request resolved unparsable / errcode ≠ 0 / without a feature map →
// queryFeatures returns undefined → fillSimulated (feature-bridge.ts:157-159).
export const answerBad = () => {
  if (phase !== 'waiting-answer') return
  applySimulated()
  phase = 'settled'
}

// The 5s timer won the race (feature-bridge.ts:150-152): result undefined →
// fillSimulated. Also covers whenReady never resolving (waiting-bridge).
export const probeTimeout = () => {
  if (phase !== 'waiting-bridge' && phase !== 'waiting-answer') return
  applySimulated()
  phase = 'settled'
}

// setFeatureOverride(key, value) (feature-bridge.ts:102-107): null deletes
// the override, otherwise it is stored; simulated mode re-applies the fill.
export const setOvOpen = (value: 'absent' | 'true' | 'false') => {
  if (mode === 'none') return
  ovOpen = value
  applySimulated()
}

export const setOvNav = (value: 'absent' | 'true' | 'false') => {
  if (mode === 'none') return
  ovNav = value
  applySimulated()
}

// setSimulatedFeatureOverrides (feature-bridge.ts:96-100): replaces the whole
// override map, then re-applies the fill in simulated mode.
export const setOverridesAll = (o: false | true, n: false | true) => {
  if (mode === 'none') return
  ovOpen = o ? 'true' : 'false'
  ovNav = n ? 'true' : 'false'
  applySimulated()
}

// useOpenSession.start(target) (useOpenSession.ts:22-28). The target type is
// out of this model; the guard chain is what the properties check.
export const tapOpen = () => {
  if (opening) return // guard: opening.value (useOpenSession.ts:23)
  if (stOpen !== true) {
    // featureSupported('open-session') !== true → unsupported toast (useOpenSession.ts:24-27)
    if (unsupportedToasts >= 1) return // bound: one unsupported toast per run
    unsupportedToasts = unsupportedToasts + 1
    return
  }
  if (taps >= 1) return // bound: one open per run
  opening = true // useOpenSession.ts:28
  taps = taps + 1
}

// openSession resolved (useOpenSession.ts:30-35). session-bridge is modelled
// as a black box answering one of its five documented outcomes
// (session-bridge.ts:31, classifyAnswer).
export const openResolves = (r: 'ok' | 'unavailable' | 'unsupported' | 'failed' | 'timeout') => {
  if (!opening) return
  if (completions >= 1) return // bound
  completions = completions + 1
  if (r === 'ok') {
    closes = closes + 1 // send('close-page') (useOpenSession.ts:31)
  } else {
    otherToasts = otherToasts + 1 // error toast for the mapped reason (useOpenSession.ts:32)
  }
  opening = false // finally (useOpenSession.ts:34)
}

// ---------------------------------------------------------------------------
// Invariants.
// ---------------------------------------------------------------------------

// The opening guard allows exactly one openSession in flight per composable
// instance (useOpenSession.ts:23,28).
export const NoDoubleOpen = () => !(opening && taps !== completions + 1)

// Every opened tap completes exactly once, and every completion either closes
// the page or shows exactly one failure toast (useOpenSession.ts:30-34).
export const OpenAccounting = () =>
  taps === completions + (opening ? 1 : 0) && otherToasts + closes === completions

// The feature state must always equal "overrides applied over the current
// source of truth" — the wire answer once it exists, else the all-granted
// fill in simulated mode, else unknown in native mode. A stale result or an
// override leaking into (or vanishing from) the state breaks this.
export const StateMatchesSource = () => {
  if (mode === 'native') {
    const wantOpen = wireSet ? wireOpen : 'unknown'
    const wantNav = wireSet ? wireNav : 'unknown'
    return stOpen === wantOpen && stNav === wantNav
  }
  if (mode === 'simulated') {
    const baseOpen = wireSet ? wireOpen : true
    const baseNav = wireSet ? wireNav : true
    const wantOpen = ovOpen === 'absent' ? baseOpen : ovOpen === 'true'
    const wantNav = ovNav === 'absent' ? baseNav : ovNav === 'true'
    return stOpen === wantOpen && stNav === wantNav
  }
  return stOpen === 'unknown' && stNav === 'unknown'
}
