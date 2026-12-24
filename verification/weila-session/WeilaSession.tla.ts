let state:
  | 'idle'
  | 'initializing'
  | 'login-pending'
  | 'ready'
  | 'failed-no-creds'
  | 'failed-init'
  | 'failed-login'
  | 'failed-kicked' = 'idle'
let core = false
let coreEver = false
let userInfo = false
let pending: 0 | 1 | 2 = 0
let attempt = 0
let kicksThisAttempt = 0
let creds = false
let coreFast = false
let initInFlight = false
let loginInFlight = false
let bodyPhase: 0 | 1 | 2 = 0
let starts = 0
let initCalls = 0
let loginCalls = 0
let kicks = 0
let kicksUnderStart = 0

export const start = () => {
  if (pending !== 0) return
  if (state === 'ready') return
  if (state === 'initializing' || state === 'login-pending') return
  if (starts >= 3) return
  starts = starts + 1
  attempt = starts
  kicksThisAttempt = 0
  if (!creds) {
    state = 'failed-no-creds'
    attempt = 0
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
  !(
    pending === 1 &&
    !(state === 'initializing' || state === 'login-pending' || state === 'failed-kicked')
  )
export const KickNotSwallowed = () => !(state === 'ready' && kicksUnderStart > kicks)

export const FailedInitNoKick = () => !(state === 'failed-init' && kicksUnderStart > kicks)
export const FailedLoginHasCore = () => !(state === 'failed-login' && !core)
