type Status = 'idle' | 'starting' | 'tracking' | 'denied' | 'unsupported' | 'error'
type BeginStartOutcome = 'ok' | 'denied' | 'invalid' | 'dialog' | 'timeout'
type RenewOutcome = 'ok' | 'other'
type GetOutcome = 'ok0' | 'ok1' | 'miss' | 'denied' | 'invalid'
type Freshness = 'fresh' | 'stale'
type TimerKind = 'poll' | 'begin'

let hasSource!: boolean
let status: Status = 'idle'
let running = false
let startRetries = 0
let permissionWaitRetries = 0
let pointTime: null | 0 | 1 = null
let begins = 0
let freshStartOk = false
let taps = 0
let beginStarts: Freshness[] = []
let getPendings: Freshness[] = []
let renewStartPendings: Freshness[] = []
let pollTimers: TimerKind[] = []
let renewTimers = 0

const scheduleRenewal = (): void => {
  if (renewTimers > 0) renewTimers = renewTimers - 1
  renewTimers = renewTimers + 1
}

const clearStoredPoll = (): void => {
  if (pollTimers.length > 0) pollTimers = pollTimers.slice(0, pollTimers.length - 1)
}

const clearTimers = (): void => {
  clearStoredPoll()
  if (renewTimers > 0) renewTimers = renewTimers - 1
}

const beginBody = (): void => {
  if (!running || !hasSource) return
  clearTimers()
  status = 'starting'
  begins = begins + 1
  freshStartOk = false
  beginStarts = [...beginStarts.map((): Freshness => 'stale'), 'fresh']
  getPendings = getPendings.map((): Freshness => 'stale')
  renewStartPendings = renewStartPendings.map((): Freshness => 'stale')
}

const haltError = (): void => {
  status = 'error'
  running = false
  clearTimers()
}

const haltDenied = (): void => {
  status = 'denied'
  running = false
  clearTimers()
}

const startBody = (): void => {
  if (!hasSource) {
    status = 'unsupported'
    return
  }
  if (running) return
  startRetries = 0
  permissionWaitRetries = 0
  running = true
  beginBody()
}

const stopBody = (): void => {
  if (!running) return
  running = false
  begins = begins + 1
  freshStartOk = false
  beginStarts = beginStarts.map((): Freshness => 'stale')
  getPendings = getPendings.map((): Freshness => 'stale')
  renewStartPendings = renewStartPendings.map((): Freshness => 'stale')
  clearTimers()
  status = 'idle'
}

export const startTap = (): void => {
  taps = taps + 1
  startBody()
}

export const stopTap = (): void => {
  stopBody()
}

export const visibilityHidden = (): void => {
  stopBody()
}

export const visibilityVisible = (): void => {
  if (status === 'denied' || status === 'unsupported') return
  if (running) return
  startBody()
}

export const resolveBeginStart = (outcome: BeginStartOutcome, i: 0 | 1): void => {
  if (i >= beginStarts.length) return
  const fresh = beginStarts[i] === 'fresh'
  beginStarts = beginStarts.slice(0, i).concat(beginStarts.slice(i + 1))
  if (!running) return
  if (!fresh) return
  if (outcome === 'ok') {
    startRetries = 0
    permissionWaitRetries = 0
    freshStartOk = true
    status = 'tracking'
    scheduleRenewal()
    getPendings = [...getPendings, 'fresh']
    return
  }
  if (outcome === 'timeout') {
    haltError()
    return
  }
  if (outcome === 'denied') {
    haltDenied()
    return
  }
  if (outcome === 'dialog') {
    if (permissionWaitRetries < 12) {
      permissionWaitRetries = permissionWaitRetries + 1
      clearStoredPoll()
      pollTimers = [...pollTimers, 'begin']
      return
    }
  } else {
    if (startRetries < 3) {
      startRetries = startRetries + 1
      clearStoredPoll()
      pollTimers = [...pollTimers, 'begin']
      return
    }
  }
  haltError()
}

export const resolveRenewStart = (outcome: RenewOutcome, i: 0 | 1): void => {
  if (i >= renewStartPendings.length) return
  const fresh = renewStartPendings[i] === 'fresh'
  renewStartPendings = renewStartPendings.slice(0, i).concat(renewStartPendings.slice(i + 1))
  if (!running || !fresh) return
  if (outcome === 'ok') scheduleRenewal()
}

export const resolveGet = (outcome: GetOutcome, i: 0 | 1): void => {
  if (i >= getPendings.length) return
  const fresh = getPendings[i] === 'fresh'
  getPendings = getPendings.slice(0, i).concat(getPendings.slice(i + 1))
  if (!running || !fresh) return
  if (outcome === 'denied') {
    haltDenied()
    return
  }
  if (outcome === 'invalid') {
    beginBody()
    return
  }

  if (outcome === 'ok0' || outcome === 'ok1') {
    const t = outcome === 'ok1' ? 1 : 0
    if (pointTime === null || t >= pointTime) pointTime = t
  }
  clearStoredPoll()
  pollTimers = [...pollTimers, 'poll']
}

export const firePollTimer = (i: 0 | 1): void => {
  if (i >= pollTimers.length) return
  const kind = pollTimers[i]
  pollTimers = pollTimers.slice(0, i).concat(pollTimers.slice(i + 1))
  if (kind === 'poll') {
    if (running && status === 'tracking') getPendings = [...getPendings, 'fresh']
  } else {
    beginBody()
  }
}

export const fireRenewTimer = (): void => {
  if (renewTimers === 0) return
  renewTimers = renewTimers - 1
  if (running && status === 'tracking') renewStartPendings = [...renewStartPendings, 'fresh']
}

export const noTrackingWithoutStartOk = (): boolean => status !== 'tracking' || freshStartOk

export const singlePollTimer = (): boolean => pollTimers.length <= 1

export const singleRenewTimer = (): boolean => renewTimers <= 1

export const stoppedReleasesTimers = (): boolean =>
  running || (pollTimers.length === 0 && renewTimers === 0)

export const terminalHasNoPendingBegin = (): boolean =>
  (status !== 'denied' && status !== 'error') || beginStarts.every((f) => f !== 'fresh')

export const retriesBounded = (): boolean => startRetries <= 3 && permissionWaitRetries <= 12

const deniedUnsupportedSticky = (before: { status: Status; taps: number }): boolean =>
  (before.status !== 'denied' && before.status !== 'unsupported') ||
  taps > before.taps ||
  (status !== 'starting' && status !== 'tracking')

const pointTimeNeverDecreases = (before: { pointTime: null | 0 | 1 }): boolean =>
  pointTime === before.pointTime ||
  (before.pointTime === null && pointTime !== null) ||
  (pointTime !== null && before.pointTime !== null && pointTime >= before.pointTime)

type BeforeState = { status: Status; taps: number; pointTime: null | 0 | 1 }

/** @always */
export const safetyStepProperties = (before: BeforeState): boolean =>
  deniedUnsupportedSticky(before) && pointTimeNeverDecreases(before)

/** @constraint */
export const small = (): boolean =>
  begins < 7 &&
  taps < 4 &&
  getPendings.length < 3 &&
  renewStartPendings.length < 3 &&
  renewTimers < 3 &&
  pollTimers.length < 4 &&
  beginStarts.length < 4
