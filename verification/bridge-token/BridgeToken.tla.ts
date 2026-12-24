let cred: 'none' | 't1' | 't2' = 'none'

let phase: 'idle' | 'readyWait' | 'answerWait' | 'loginWait' = 'idle'

let bridgeUp: boolean = false

let nativeFailed: boolean = false
let joined: boolean = false

let lastCredAtDecision: 'none' | 't1' | 't2' = 'none'
let lastOutcome:
  | 'start'
  | 'cred'
  | 'native'
  | 'login'
  | 'AUTH_REQUIRED'
  | 'BRIDGE_TIMEOUT'
  | 'BRIDGE_UNAVAILABLE'
  | 'NATIVE_ERROR'
  | 'BRIDGE_INVALID_RESPONSE'
  | 'LOGIN_FAIL' = 'start'

let lastNativeFailed: boolean = false

let loginConfigured: boolean

export const call = () => {
  if (cred !== 'none') {
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    return
  }
  if (phase !== 'idle') {
    joined = true
    return
  }

  nativeFailed = false
  joined = false
  if (bridgeUp) {
    phase = 'answerWait'
  } else {
    phase = 'readyWait'
  }
}

export const bridgeReady = (hasBridge: boolean) => {
  if (bridgeUp) return
  bridgeUp = true
  if (phase !== 'readyWait') {
    return
  }
  if (!hasBridge) {
    nativeFailed = true
    if (cred !== 'none') {
      lastCredAtDecision = cred
      lastOutcome = 'cred'
      settle()
      return
    }
    if (!loginConfigured) {
      lastCredAtDecision = 'none'
      lastOutcome = 'BRIDGE_UNAVAILABLE'
      settle()
      return
    }
    phase = 'loginWait'
    return
  }
  phase = 'answerWait'
}

export const timeoutFire = () => {
  if (phase !== 'readyWait' && phase !== 'answerWait') return
  nativeFailed = true

  if (cred !== 'none') {
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (!loginConfigured) {
    lastCredAtDecision = 'none'
    lastOutcome = 'BRIDGE_TIMEOUT'
    settle()
    return
  }
  phase = 'loginWait'
}

export const nativeAnswer = (kind: 'ok' | 'err' | 'blank' | 'invalid') => {
  if (phase !== 'answerWait') return
  if (kind === 'ok') {
    nativeFailed = false
    if (cred !== 'none') {
      lastCredAtDecision = cred
      lastOutcome = 'cred'
      settle()
      return
    }
    lastCredAtDecision = 'none'
    lastOutcome = 'native'
    settle()
    return
  }

  nativeFailed = true
  if (cred !== 'none') {
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (!loginConfigured) {
    lastCredAtDecision = 'none'
    lastOutcome =
      kind === 'err'
        ? 'NATIVE_ERROR'
        : kind === 'blank'
          ? 'AUTH_REQUIRED'
          : 'BRIDGE_INVALID_RESPONSE'
    settle()
    return
  }
  phase = 'loginWait'
}

export const loginResolves = (kind: 'ok' | 'blank' | 'fail') => {
  if (phase !== 'loginWait') return
  if (cred !== 'none') {
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (kind === 'ok') {
    lastCredAtDecision = 'none'
    lastOutcome = 'login'
    settle()
    return
  }
  if (kind === 'blank') {
    lastCredAtDecision = 'none'
    lastOutcome = 'AUTH_REQUIRED'
    settle()
    return
  }
  lastCredAtDecision = 'none'
  lastOutcome = 'LOGIN_FAIL'
  settle()
}

export const credentialSet = (t: 't1' | 't2') => {
  cred = t
}

export const credentialClear = () => {
  if (cred === 'none') return
  cred = 'none'
}

function settle() {
  lastNativeFailed = nativeFailed
  phase = 'idle'
  joined = false
}

export const CredWins = () => lastCredAtDecision === 'none' || lastOutcome === 'cred'

export const LoginOnlyAfterNativeFailure = () => lastOutcome !== 'login' || lastNativeFailed
