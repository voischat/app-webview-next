/**
 * BridgeTokenFetch.tla.ts — model of the errcode-31 session invalidation in
 * apps/website/src/api/client.ts at commit 2e8bdfa, racing with account
 * switching and concurrent requests.
 *
 * weilaFetch/weilaUpload attach the token they got from buildAuthUrl
 * (client.ts:134, 140) and, on a non-zero errcode, call serverFailure
 * (client.ts:58-61) → invalidateRejectedSession (client.ts:52-56):
 *
 *   function invalidateRejectedSession(errcode: number): void {
 *     if (errcode !== AUTH_EXPIRED_ERRCODE) return
 *     const { session } = useCredentialSession()
 *     if (session.value) session.value = null
 *   }
 *
 * At commit 2e8bdfa it cleared whatever session was current at response time;
 * the token the request actually carried was not passed in and not compared,
 * and this model found the stale-31 race. The code now threads the used token
 * through serverFailure and clears only when the session still holds it, and
 * the model below mirrors that fixed check.
 *
 * Link to BridgeToken.tla.ts: the token a request carries is what
 * `bridge.getAccessToken()` resolved at buildAuthUrl (client.ts:134). With a
 * credential session present it is that session's token (client.ts:106-107,
 * synchronously); without one it is the native page-params or fixed-account
 * login token — 'other', an account the H5 session does not know. A read that
 * is still pending resolves at settle with the same two shapes: the credential
 * re-read wins (client.ts:81/83/87) or 'other'. The `capturing` slot models
 * that resolution point.
 *
 * Excluded (see README): HTTP failure statuses (no invalidation, client.ts:63-69
 * and 104), fetch timeouts (TIMEOUT_ERRCODE -1, no invalidation, client.ts:71-87),
 * colada query bookkeeping, and weilaUpload's own wiring (it shares
 * serverFailure verbatim, client.ts:129).
 */

// The credential session (useCredentialSession().session.value?.token).
// 'none' = session.value null; 't1'/'t2' are distinct signed-in accounts.
let cred: 'none' | 't1' | 't2' = 'none'

// One slot per concurrent request lane. The code allows any number of
// in-flight weilaFetch calls; two suffice to exhibit every interleaving of
// the race. 'free' = idle; 'capturing' = buildAuthUrl awaiting the token
// (client.ts:93/134); otherwise the token attached to the request
// (client.ts:140).
let slotA: 'free' | 'capturing' | 't1' | 't2' | 'other' = 'free'
let slotB: 'free' | 'capturing' | 't1' | 't2' | 'other' = 'free'

// Recording of the last errcode-31 invalidation that actually cleared a
// session (client.ts:55). lastClearHad = the session token before the clear;
// lastClearUsed = the token the clearing request carried. 'none' = no clear
// has happened yet.
let lastClearHad: 'none' | 't1' | 't2' = 'none'
let lastClearUsed: 'none' | 't1' | 't2' | 'other' = 'none'

// The most recent errcode-31 response: the token the request carried, the
// session token at that moment, and whether the session was cleared. The
// fixed invalidateRejectedSession clears only when those tokens match.
let last31Used: 'none' | 't1' | 't2' | 'other' = 'none'
let last31Had: 'none' | 't1' | 't2' = 'none'
let last31PostCred: 'none' | 't1' | 't2' = 'none'
let last31Cleared = false

// A request lane starts: buildAuthUrl calls bridge.getAccessToken().
// With a session present the token resolves synchronously (client.ts:106-107);
// otherwise the read is pending and resolves later.
export const beginRequest = (which: 'A' | 'B') => {
  if (which === 'A') {
    if (slotA !== 'free') return
    slotA = cred === 'none' ? 'capturing' : cred
    return
  }
  if (slotB !== 'free') return
  slotB = cred === 'none' ? 'capturing' : cred
}

// The pending token read resolves (BridgeToken.tla.ts settle): the credential
// re-read at settle (client.ts:81/83/87) returns exactly the session that is
// current then — so a session token is captured only when it IS the current
// one; otherwise the request carries the native or login token ('other'),
// only possible while no session exists (with a session present the re-read
// would have won).
export const tokenCaptured = (which: 'A' | 'B', token: 't1' | 't2' | 'other') => {
  if (which === 'A') {
    if (slotA !== 'capturing') return
    if (token === 'other' && cred !== 'none') return
    if (token !== 'other' && token !== cred) return
    slotA = token
    return
  }
  if (slotB !== 'capturing') return
  if (token === 'other' && cred !== 'none') return
  if (token !== 'other' && token !== cred) return
  slotB = token
}

// selectSession (auth/index.ts:12-20) — the account switch, reachable any
// time the event loop allows (useAccounts.ts:21/54; a Vue watcher flush can
// run between any two macrotasks, including while requests are in flight).
export const switchTo = (t: 't1' | 't2') => {
  cred = t
}

// The server answers one request with an envelope errcode (client.ts:107-108).
// 'ok' = errcode 0; 'err31' = AUTH_EXPIRED_ERRCODE; 'err5' = any other
// server error. The lane frees after its verdict either way.
export const respond = (which: 'A' | 'B', code: 'ok' | 'err31' | 'err5') => {
  const slot = which === 'A' ? slotA : slotB
  if (slot === 'free' || slot === 'capturing') return // no request in flight
  if (code === 'err31') {
    // client.ts:52-56 — clear only when the session still holds the token the
    // request authenticated with (usedToken = slot).
    last31Used = slot
    last31Had = cred
    last31Cleared = slot === cred
    if (slot === cred) {
      lastClearHad = cred
      lastClearUsed = slot
      cred = 'none'
    }
    last31PostCred = cred
  }
  if (which === 'A') slotA = 'free'
  else slotB = 'free'
}

// ---------------------------------------------------------------- invariants

// An errcode-31 response must not clear a session other than the one the
// request authenticated as.
export const Stale31SparesNewerSession = () => lastClearUsed === 'none' || lastClearHad === lastClearUsed

// A matching errcode 31 clears the session, and a mismatched or no-session 31
// leaves it alone. Removing the clear, or clearing without comparing, fails.
export const Respond31MatchesToken = () =>
  last31Used === 'none' ||
  (last31Cleared === (last31Had !== 'none' && last31Used === last31Had) &&
    last31PostCred === (last31Cleared ? 'none' : last31Had))

// Bookkeeping sanity: a recorded clear only exists together with a session it
// dropped.
export const ClearClearedSomething = () => lastClearUsed === 'none' || lastClearHad !== 'none'
