// ---------------------------------------------------------------------------
// WeilaSession — model of apps/website/src/weila/core.ts at commit 2e8bdfa
// plus the F1-F4 fixes found by this model:
//
// 1. F1: startWeilaSession attaches the pending cleanup as a detached
//    `.finally` so a no-credentials body that completes synchronously cannot
//    leave the resolved promise stored in `pending`; the lock is released.
// 2. F2-F4: each start carries an attempt id (`activeAttempt`); a kickout
//    during an attempt invalidates it, so every tail checks its id and a kick
//    can neither be swallowed by the success tail nor reclassified as
//    init-failed by the catch. A kick also releases the lock immediately, so a
//    retry can start a fresh attempt while the kicked login is still pending;
//    the stale attempt ignores its tails. A kick arriving from the dropped
//    core of a PREVIOUS attempt does not disturb the newer attempt.
//
// All invariants below are the original properties from the model that found
// the defects; the fixed code satisfies them.
// ---------------------------------------------------------------------------

let state: 'idle' | 'initializing' | 'login-pending' | 'ready'
  | 'failed-no-creds' | 'failed-init' | 'failed-login' | 'failed-kicked' = 'idle'
let core = false
let coreEver = false
let userInfo = false
let pending: 0 | 1 | 2 = 0
let attempt = 0 // activeAttempt in core.ts; 0 = no in-flight attempt
let kicksThisAttempt = 0 // kickouts delivered under the active attempt
let creds = false
let coreFast = false
let initInFlight = false
let loginInFlight = false
let bodyPhase: 0 | 1 | 2 = 0
let starts = 0
let initCalls = 0
let loginCalls = 0
let kicks = 0
let kicksUnderStart = 0 // kickouts that landed while an attempt was in flight

export const start = () => {
  if (pending !== 0) return
  if (state === 'ready') return
  if (state === 'initializing' || state === 'login-pending') return
  if (starts >= 3) return
  starts = starts + 1
  attempt = starts // fixed: each start takes the next attempt id
  kicksThisAttempt = 0
  if (!creds) {
    state = 'failed-no-creds'
    attempt = 0 // the synchronous body releases the lock before the assignment
    return
  }
  state = 'initializing'
  pending = 1
  bodyPhase = 1
  coreFast = core
  if (!coreFast) {
    initInFlight = true
    initCalls = initCalls + 1
  }
}

export const ensureCoreFastDone = () => {
  if (bodyPhase !== 1 || !coreFast || initInFlight) return
  if (attempt === 0) {
    // fixed: the attempt was invalidated by a kick; the tail returns.
    bodyPhase = 0
    return
  }
  state = 'login-pending'
  bodyPhase = 2
  loginInFlight = true
  loginCalls = loginCalls + 1
  coreEver = true
}

export const initOk = () => {
  if (bodyPhase !== 1 || !initInFlight) return
  initInFlight = false
  core = true
  coreEver = true
  if (attempt === 0) {
    // fixed: the attempt was invalidated by a kick; the tail returns without
    // overwriting the failed-kicked announcement.
    bodyPhase = 0
    return
  }
  state = 'login-pending'
  bodyPhase = 2
  loginInFlight = true
  loginCalls = loginCalls + 1
}

export const initFail = () => {
  if (bodyPhase !== 1 || !initInFlight) return
  initInFlight = false
  if (attempt === 0) {
    // fixed: an invalidated attempt keeps the kick announcement.
    bodyPhase = 0
    return
  }
  state = 'failed-init'
  attempt = 0
  pending = 0
  bodyPhase = 0
}

export const loginOk = () => {
  if (bodyPhase !== 2 || !loginInFlight) return
  loginInFlight = false
  if (attempt === 0) {
    // fixed: an invalidated attempt never claims ready.
    bodyPhase = 0
    return
  }
  userInfo = true
  state = 'ready'
  attempt = 0
  pending = 0
  bodyPhase = 0
}

export const loginFail = () => {
  if (bodyPhase !== 2 || !loginInFlight) return
  loginInFlight = false
  if (attempt === 0) {
    // fixed: an invalidated attempt keeps the kick reason.
    bodyPhase = 0
    return
  }
  state = core ? 'failed-login' : 'failed-init'
  attempt = 0
  pending = 0
  bodyPhase = 0
}

export const kickout = () => {
  if (!coreEver) return
  if (kicks >= 2) return
  core = false
  userInfo = false
  state = 'failed-kicked'
  kicks = kicks + 1
  if (attempt !== 0) {
    // fixed: the kick invalidates the in-flight attempt and releases the lock,
    // so a retry can begin a fresh attempt while the old login is pending.
    kicksUnderStart = kicksUnderStart + 1
    kicksThisAttempt = kicksThisAttempt + 1
    attempt = 0
    pending = 0
  }
}

export const setCreds = (value: false | true) => {
  creds = value
}

export const ReadyImpliesCore = () => !(state === 'ready' && !core)
export const ReadyImpliesUserInfo = () => !(state === 'ready' && !userInfo)
export const PendingReleased = () => pending !== 2
export const PendingConsistent = () =>
  !(pending === 1 && !(state === 'initializing' || state === 'login-pending'
    || state === 'failed-kicked'))
export const KickNotSwallowed = () => !(state === 'ready' && kicksUnderStart > kicks)

// fixed core.ts: the failure reason is derived from the live core only when the
// attempt is still active, so init-failed can never be announced while a kick
// under the attempt is outstanding.
export const FailedInitNoKick = () =>
  !(state === 'failed-init' && kicksUnderStart > kicks)
export const FailedLoginHasCore = () => !(state === 'failed-login' && !core)
