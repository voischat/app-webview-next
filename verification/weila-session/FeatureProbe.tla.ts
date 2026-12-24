let mode: 'none' | 'native' | 'simulated' = 'none'
let probed = false
let phase: 'idle' | 'waiting-bridge' | 'waiting-answer' | 'settled' = 'idle'
let bridgeSupported = false
let wireSet = false
let wireOpen = false
let wireNav = false
let stOpen: true | false | 'unknown' = 'unknown'
let stNav: true | false | 'unknown' = 'unknown'
let ovOpen: 'absent' | 'true' | 'false' = 'absent'
let ovNav: 'absent' | 'true' | 'false' = 'absent'

let opening = false
let taps = 0
let completions = 0
let unsupportedToasts = 0
let otherToasts = 0
let closes = 0

const applySimulated = () => {
  if (mode !== 'simulated') return
  const baseOpen = wireSet ? wireOpen : true
  const baseNav = wireSet ? wireNav : true
  stOpen = ovOpen === 'absent' ? baseOpen : ovOpen === 'true'
  stNav = ovNav === 'absent' ? baseNav : ovNav === 'true'
}

export const createSupport = (envNative: false | true, dbg: false | true, sim: false | true) => {
  if (mode !== 'none') return
  mode = envNative ? (dbg && sim ? 'simulated' : 'native') : 'simulated'
  bridgeSupported = envNative
  if (mode === 'simulated') {
    applySimulated()
  } else {
    stOpen = 'unknown'
    stNav = 'unknown'
  }
}

export const probe = () => {
  if (mode === 'none') return
  if (probed) return
  probed = true
  if (!bridgeSupported) {
    applySimulated()
    phase = 'settled'
    return
  }
  phase = 'waiting-bridge'
}

export const bridgeReady = () => {
  if (phase !== 'waiting-bridge') return
  phase = 'waiting-answer'
}

export const answerArrives = (o: false | true, n: false | true) => {
  if (phase !== 'waiting-answer') return
  wireSet = true
  wireOpen = o
  wireNav = n
  if (mode === 'simulated') {
    stOpen = ovOpen === 'absent' ? o : ovOpen === 'true'
    stNav = ovNav === 'absent' ? n : ovNav === 'true'
  } else {
    stOpen = o
    stNav = n
  }
  phase = 'settled'
}

export const answerBad = () => {
  if (phase !== 'waiting-answer') return
  applySimulated()
  phase = 'settled'
}

export const probeTimeout = () => {
  if (phase !== 'waiting-bridge' && phase !== 'waiting-answer') return
  applySimulated()
  phase = 'settled'
}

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

export const setOverridesAll = (o: false | true, n: false | true) => {
  if (mode === 'none') return
  ovOpen = o ? 'true' : 'false'
  ovNav = n ? 'true' : 'false'
  applySimulated()
}

export const tapOpen = () => {
  if (opening) return
  if (stOpen !== true) {
    if (unsupportedToasts >= 1) return
    unsupportedToasts = unsupportedToasts + 1
    return
  }
  if (taps >= 1) return
  opening = true
  taps = taps + 1
}

export const openResolves = (r: 'ok' | 'unavailable' | 'unsupported' | 'failed' | 'timeout') => {
  if (!opening) return
  if (completions >= 1) return
  completions = completions + 1
  if (r === 'ok') {
    closes = closes + 1
  } else {
    otherToasts = otherToasts + 1
  }
  opening = false
}

export const NoDoubleOpen = () => !(opening && taps !== completions + 1)

export const OpenAccounting = () =>
  taps === completions + (opening ? 1 : 0) && otherToasts + closes === completions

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
