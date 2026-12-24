/**
 * BridgeToken.tla.ts — model of the single-flight token read in
 * apps/website/src/bridge/client.ts (`createAppBridge` → `getAccessToken`) at
 * commit 2e8bdfa, with the credential session it reads
 * (apps/website/src/auth/index.ts, written by useAccounts / selectSession).
 *
 * The real code has three interleaving points inside one pending read:
 *
 *   1. `readNativeAccessToken` awaits `source.whenReady()` and the 10s timer
 *      (client.ts:33-44) — the timer is folded into the phase guards: it can
 *      only move the read to the catch (client.ts:82-93), never back to a
 *      wait or a late dispatch (the `active` guard, client.ts:35, pinned by
 *      client.test.ts:257-305),
 *   2. then awaits `native.request('get-page-params', ...)` under the same
 *      timer (client.ts:39),
 *   3. `readAccessToken`'s catch awaits `source.login()` (client.ts:86).
 *
 * Each await boundary is its own exported action so another action (a
 * credential switch, the native answer, the timer, the login) can run between
 * them, as the real event loop allows. Everything between two awaits that is
 * synchronous in the real code is kept inside one action: the response parse
 * (client.ts:45-63 is synchronous over the already-resolved race value) and the
 * credential re-reads (client.ts:81, 83, 87 are synchronous continuations).
 *
 * Excluded (see README): blank credential sessions (selectSession rejects
 * blank tokens, auth/index.ts:13; a blank token can only arrive through
 * corrupted or legacy sessionStorage, pinned by client.test.ts:78-92),
 * `BridgeProtocolError` as a distinct source (same outcome as an invalid
 * envelope, client.ts:65-70), and page-hash changes (captured before the wait,
 * client.ts:24, pinned by client.test.ts:182-205).
 */

// The H5 credential session token, read by bridge/index.ts:13
// (`credentialToken: () => useCredentialSession().session.value?.token`).
// 'none' = no session (session.value null). 't1'/'t2' stand for distinct
// signed-in accounts; real tokens are opaque strings.
let cred: 'none' | 't1' | 't2' = 'none'

// Phase of the one shared token read. `pending` in client.ts:17/111 exists
// exactly when phase !== 'idle'.
//   readyWait  — awaiting source.whenReady() under the 10s timer (client.ts:33)
//   answerWait — request dispatched, awaiting native.request (client.ts:39)
//   loginWait  — native read failed, awaiting source.login() (client.ts:86)
let phase: 'idle' | 'readyWait' | 'answerWait' | 'loginWait' = 'idle'

// whenWebviewBridge caches its promise, so ready resolves once and later
// reads pass through it instantly (useWebviewBridge.ts, pending ??=).
let bridgeUp: boolean = false

// State of the current read, reset by every read start (call → read branch).
let nativeFailed: boolean = false // the native read ended in an error before the catch
let joined: boolean = false // at least one getAccessToken caller joined the in-flight read

// The credential value seen at the last settle decision, and what the read
// then returned or threw. Recording variables: they capture the decision the
// code makes at client.ts:81, 83-84, 87-88 and at the direct path 106-107.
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

let lastNativeFailed: boolean = false // nativeFailed as seen at the last settle decision

// index.ts:12 — `login: import.meta.env.DEV || isWebviewDebug() ? getDebugAccessToken : undefined`.
// No initializer: both configurations are initial states (prod without the
// fixed-account fallback, dev/debug preview with it).
let loginConfigured: boolean

// getAccessToken (client.ts:104-115).
export const call = () => {
  if (cred !== 'none') {
    // client.ts:106-107 — the explicit session wins synchronously, without
    // native, login, or the pending read (pinned by client.test.ts:43-60).
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    return
  }
  if (phase !== 'idle') {
    // client.ts:111 — a caller while a read is pending joins it and never
    // starts a second native read (pinned by client.test.ts:134-156, 352-366).
    joined = true
    return
  }
  // client.ts:111-113 — readAccessToken() runs synchronously to its first
  // await (client.ts:33): when the bridge is already up the race's ready
  // branch is a microtask that beats the timer, so the request dispatch is
  // fixed here; otherwise the read waits for ready under the timer.
  nativeFailed = false
  joined = false
  if (bridgeUp) {
    phase = 'answerWait'
  } else {
    phase = 'readyWait'
  }
}

// source.whenReady() resolution (client.ts:33-39). Parameter: whether the
// ready bridge exists (client.ts:36-38 covers undefined).
export const bridgeReady = (hasBridge: boolean) => {
  if (bridgeUp) return // the shared promise resolves once
  bridgeUp = true
  if (phase !== 'readyWait') {
    // resolves for future reads only; the current read is elsewhere
    return
  }
  if (!hasBridge) {
    // client.ts:37-38 — BRIDGE_UNAVAILABLE → readAccessToken catch (82-93),
    // which runs synchronously after the await throws.
    nativeFailed = true
    if (cred !== 'none') {
      // client.ts:83-84 — the catch re-checks the credential first
      lastCredAtDecision = cred
      lastOutcome = 'cred'
      settle()
      return
    }
    if (!loginConfigured) {
      // client.ts:85 — the original error propagates
      lastCredAtDecision = 'none'
      lastOutcome = 'BRIDGE_UNAVAILABLE'
      settle()
      return
    }
    phase = 'loginWait' // client.ts:86
    return
  }
  phase = 'answerWait' // client.ts:39 — native.request begins, same continuation
}

// The ACCESS_TOKEN_TIMEOUT_MS timer (client.ts:41-43). One timer covers the
// ready wait and the native request together (docs/engineering/
// bridge-token-redesign.md:64, pinned by client.test.ts:239-255).
export const timeoutFire = () => {
  if (phase !== 'readyWait' && phase !== 'answerWait') return
  nativeFailed = true // the native read failed by deadline (client.ts:41-43)
  // The race rejects; readAccessToken's catch runs in the same continuation.
  if (cred !== 'none') {
    // client.ts:83-84
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (!loginConfigured) {
    // client.ts:85 — the timeout error itself propagates (client.test.ts:216-237)
    lastCredAtDecision = 'none'
    lastOutcome = 'BRIDGE_TIMEOUT'
    settle()
    return
  }
  phase = 'loginWait' // client.ts:86 — login may still rescue (client.test.ts:390-406)
}

// native.request('get-page-params', ...) resolution (client.ts:39 → 45-71).
// kind: ok = errcode 0 with a non-blank token; err = non-zero errcode
// (NATIVE_ERROR); blank = errcode 0 with an empty token (AUTH_REQUIRED);
// invalid = unparseable or implausible envelope (BRIDGE_INVALID_RESPONSE,
// also the BridgeProtocolError mapping at client.ts:65-70).
export const nativeAnswer = (kind: 'ok' | 'err' | 'blank' | 'invalid') => {
  if (phase !== 'answerWait') return
  if (kind === 'ok') {
    // client.ts:63 → readAccessToken:80-81 — success, then a synchronous
    // credential re-read: a credential present now wins over the fresh native
    // token (pinned by client.test.ts:62-76).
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
  // client.ts:46-62 and 65-70 map the failure; readAccessToken's catch runs
  // synchronously (82-93).
  nativeFailed = true
  if (cred !== 'none') {
    // client.ts:83-84
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (!loginConfigured) {
    // client.ts:85 — the mapped native error propagates
    lastCredAtDecision = 'none'
    lastOutcome = kind === 'err' ? 'NATIVE_ERROR' : kind === 'blank' ? 'AUTH_REQUIRED' : 'BRIDGE_INVALID_RESPONSE'
    settle()
    return
  }
  phase = 'loginWait' // client.ts:86
}

// source.login() resolution (client.ts:86-92; getDebugAccessToken in dev and
// debug preview). kind: ok = token returned; blank = empty token; fail = the
// login threw (its error propagates, client.test.ts:408-423).
export const loginResolves = (kind: 'ok' | 'blank' | 'fail') => {
  if (phase !== 'loginWait') return
  if (cred !== 'none') {
    // client.ts:87-88 — the credential is re-checked after the login await
    lastCredAtDecision = cred
    lastOutcome = 'cred'
    settle()
    return
  }
  if (kind === 'ok') {
    lastCredAtDecision = 'none'
    lastOutcome = 'login' // client.ts:92
    settle()
    return
  }
  if (kind === 'blank') {
    lastCredAtDecision = 'none'
    lastOutcome = 'AUTH_REQUIRED' // client.ts:89-91
    settle()
    return
  }
  lastCredAtDecision = 'none'
  lastOutcome = 'LOGIN_FAIL' // client.ts:86 — the login error propagates
  settle()
}

// selectSession (auth/index.ts:12-20), reached from useAccounts.signIn
// (composables/useAccounts.ts:21) and useAccounts.selectAccount
// (composables/useAccounts.ts:54). Can run at any point the event loop allows.
export const credentialSet = (t: 't1' | 't2') => {
  cred = t
}

// The session dropping to null: invalidateRejectedSession for a 31 from any
// request lane (api/client.ts:52-56) or loss of the sessionStorage entry.
export const credentialClear = () => {
  if (cred === 'none') return
  cred = 'none'
}

// A read lifecycle settles: the shared promise resolves/rejects and the
// finally clears `pending` (client.ts:111-113).
function settle() {
  lastNativeFailed = nativeFailed
  phase = 'idle'
  joined = false
}

// ---------------------------------------------------------------- invariants

// A settle decision that saw a credential resolves with that credential, never
// with the native or login token. This is the "a present credential token
// wins" property (bridge/index.ts:13, docs/engineering/
// bridge-token-redesign.md:102, pinned by bridge/client.test.ts:43-76).
export const CredWins = () => lastCredAtDecision === 'none' || lastOutcome === 'cred'

// The fixed-account login fallback runs only after the native read failed or
// timed out. A successful native read never reaches login (client.ts:80-81 vs
// 82-93; pinned by client.test.ts:337-350).
export const LoginOnlyAfterNativeFailure = () => lastOutcome !== 'login' || lastNativeFailed

