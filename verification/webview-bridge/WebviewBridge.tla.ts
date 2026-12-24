let pendingKey: 'A' | 'B' | null = null
let pendingCount: 1 | 2 | 3 = 1
let timerArmed = false

let arrivedA = 0
let arrivedB = 0
let immLinesA = 0
let immLinesB = 0
let mergedNewA = 0
let mergedNewB = 0
let mergedLinesA = 0
let mergedLinesB = 0

let log = { s0: '', s1: '', s2: '', s3: '', n: 0 }

let pagehideSeen = 0
let sendLines = 0

let whenPending = false
let libReady = false
let bridge: 'none' | 'raw' | 'wrapped' = 'none'
let bridgeSets = 0
let debugMode!: boolean

const appendLog = (token: 'iA' | 'iB' | 'mA' | 'mB' | 'S') => {
  if (log.n === 0) log = { s0: token, s1: '', s2: '', s3: '', n: 1 }
  else if (log.n === 1) log = { s0: log.s0, s1: token, s2: '', s3: '', n: 2 }
  else if (log.n === 2) log = { s0: log.s0, s1: log.s1, s2: token, s3: '', n: 3 }
  else if (log.n === 3) log = { s0: log.s0, s1: log.s1, s2: log.s2, s3: token, n: 4 }
}

const flushPending = () => {
  if (pendingKey !== null && pendingCount > 1) {
    if (pendingKey === 'A') {
      mergedNewA += pendingCount - 1
      mergedLinesA += 1
      appendLog('mA')
    } else {
      mergedNewB += pendingCount - 1
      mergedLinesB += 1
      appendLog('mB')
    }
  }
  pendingCount = 1
  timerArmed = false
}

export const receiveDifferentKey = (key: 'A' | 'B') => {
  if (pendingKey === key) return
  if (key === 'A' ? arrivedA >= 3 : arrivedB >= 3) return
  flushPending()
  pendingKey = key
  pendingCount = 1
  if (key === 'A') {
    arrivedA += 1
    immLinesA += 1
    appendLog('iA')
  } else {
    arrivedB += 1
    immLinesB += 1
    appendLog('iB')
  }
}

export const receiveSameKey = (key: 'A' | 'B') => {
  if (pendingKey !== key) return
  if (key === 'A' ? arrivedA >= 3 : arrivedB >= 3) return
  if (key === 'A') arrivedA += 1
  else arrivedB += 1
  pendingCount += 1
  if (!timerArmed) timerArmed = true
}

export const timerFires = () => {
  if (!timerArmed) return
  flushPending()
}

export const pagehide = () => {
  if (pagehideSeen >= 2) return
  flushPending()
  pendingKey = null
  pagehideSeen += 1
}

export const sendDebugLine = () => {
  if (sendLines >= 2) return
  sendLines += 1
  appendLog('S')
}

export const callWhenWebviewBridge = () => {
  if (whenPending) return
  whenPending = true
  if (libReady) {
    bridge = debugMode ? 'wrapped' : 'raw'
    bridgeSets += 1
  }
}

export const bridgeDelivers = () => {
  if (libReady) return
  libReady = true
  if (whenPending) {
    bridge = debugMode ? 'wrapped' : 'raw'
    bridgeSets += 1
  }
}

export const noArrivalLost = () =>
  arrivedA === immLinesA + mergedNewA + (pendingKey === 'A' ? pendingCount - 1 : 0) &&
  arrivedB === immLinesB + mergedNewB + (pendingKey === 'B' ? pendingCount - 1 : 0)

export const mergedLinesCarryRepeats = () =>
  (mergedLinesA === 0 || mergedNewA >= mergedLinesA) &&
  (mergedLinesB === 0 || mergedNewB >= mergedLinesB)

export const firstMentionIsImmediate = () => {
  for (let i = 0; i < log.n; i++) {
    const t = i === 0 ? log.s0 : i === 1 ? log.s1 : i === 2 ? log.s2 : log.s3
    if (t === 'mA' || t === 'mB') return false
    if (t === 'iA' || t === 'iB') return true
  }
  return true
}

export const flushPrecedesNextImmediate = () =>
  !((log.s0 === 'iA' && log.s1 === 'mB') || (log.s0 === 'iB' && log.s1 === 'mA')) &&
  !((log.s1 === 'iA' && log.s2 === 'mB') || (log.s1 === 'iB' && log.s2 === 'mA')) &&
  !((log.s2 === 'iA' && log.s3 === 'mB') || (log.s2 === 'iB' && log.s3 === 'mA'))

export const pendingGroupSane = () =>
  (pendingCount > 1 ? pendingKey !== null && timerArmed : true) &&
  (timerArmed ? pendingKey !== null && pendingCount > 1 : true)

export const bridgeResolvesOnce = () => bridgeSets <= 1

export const bridgeAttachMatchesDebug = () =>
  (bridge !== 'wrapped' || debugMode) && (bridge !== 'raw' || !debugMode)

export const bridgeConsistent = () => (bridge !== 'none') === (whenPending && libReady)

/** @constraint */
export const arrivalsBounded = () => arrivedA + arrivedB < 5
