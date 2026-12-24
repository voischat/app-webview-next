// AccountSession.tla.ts — a model of the H5 account/session slice of
// apps/website at commit 2e8bdfa plus the fixes for its findings (token-aware
// 31 invalidation, sign-in selection ticket, cached selection advancing the
// ticket):
//   auth/index.ts (useCredentialSession.selectSession)
//   auth/accounts.ts (mergeAccount — checked separately in AccountMerge.tla.ts)
//   composables/useAccounts.ts (signIn, selectAccount, clearQueries)
//   composables/useAccountRegistry.ts (rememberAccount, currentKey, accounts)
//   composables/useAccountProfile.ts (useQuery key, applyProfileResult)
//   api/client.ts invalidateRejectedSession (the errcode-31 session expiry)
//
// The model keeps the object identity that the code relies on: every session
// object the code creates gets a fresh token id (tok), and session values are
// records { tok, who, src }. Record equality on a unique tok is exactly the
// reference equality that applyProfileResult's guard compares.
//
// who is the session's identity in the account universe. The model keeps ONE
// credential account (a1, whose server user id is 1) plus the device account
// (user id 3): every property below is about the session/registry/apply
// machinery, not about which distinct login name was used, and the second
// credential account only adds symmetric copies of each state. The bound keeps
// the reachable space small enough to exhaust (see README).
//   none = no session (session.value === null)
//   u1   = the credential login with its server userId known (key `user:1`)
//   u3   = the bridge (device) account (key `user:3`)
//   ca1  = the credential login with its userId still unknown (key `credentials:a1`)
// The environment mapping a1->1, device->3 is a server fact, not a code guard;
// actions that take a server answer enforce it and say so.

type Who = "none" | "u1" | "u3" | "ca1";
type Key = "u1" | "u3" | "ca1";
type Acct = "a1";
type Src = "credentials" | "bridge";
type Tok = 0 | 1 | 2 | 3 | 4;

// ---- state -----------------------------------------------------------------

// session.value — auth/index.ts:6 (null when tok is 0; the other fields are
// canonical then, mirroring the single null the code assigns)
let session = { tok: 0 as Tok, who: "none" as Who, src: "credentials" as Src };

// the profile query slot: qCap is the `selected` captured at fetch start
// (useAccountProfile.ts:48), qState says whether a result awaits the watcher.
let qCap = { tok: 0 as Tok, who: "none" as Who, src: "credentials" as Src };
let qState: "idle" | "ok" | "err" = "idle";
let qUid: 1 | 3 = 3;

// the registry sessions map (useAccountRegistry.ts:24), keyed by account key;
// 0 = no entry. Content is key-derived, so only the object id and source are
// kept; only user-keys can carry a bridge login, so a source is kept for u1
// alone (u3 is only ever written by a bridge apply, ca1 only by a credential login).
let sessOfKey: { u1: Tok; u3: Tok; ca1: Tok } = { u1: 0, u3: 0, ca1: 0 };
let sessSrcU1: Src = "credentials";

// savedCredentials membership (useAccountRegistry.ts:14 / useAccounts.ts:34)
let hasCredA1 = false;

// bridgeAccountKey (useAccountRegistry.ts:32)
let bridgeAccountKey: "" | "u1" | "u3" = "";

// object-creation counter: each new session/login object the code allocates
// (signIn response, applyProfileResult's login and fill) takes the next id.
let nextTok: 0 | 1 | 2 | 3 | 4 = 0;

// two concurrent signIn calls, e.g. a pending account switch on the home page
// and a login submit reached through the still-enabled 添加帐号 link
// (SavedLoginAccounts.vue:70 keeps the link enabled while a switch is pending).
type Slot = { active: boolean; tok: Tok; doneOk: boolean; seq: 0 | 1 | 2 | 3 | 4 | 5 };
let slotA: Slot = { active: false, tok: 0, doneOk: false, seq: 0 };
let slotB: Slot = { active: false, tok: 0, doneOk: false, seq: 0 };

// fixed useAccounts.ts: module-level selectionSeq. signIn takes ++selectionSeq
// at start and applies its tail only if it is still the latest; a cached
// selectAccount bumps it too, so an in-flight login cannot undo that selection.
let selectionSeq: 0 | 1 | 2 | 3 | 4 | 5 = 0;

// the last completed session selection and whether an expiry followed it
let lastSelTok: Tok = 0;
let expiredAfter = false;

// violation flags (sticky), each tied to one property below
let badStaleExpiry = false;
let badLateWinner = false;
let badStaleProfile = false;

// ---- helpers (not exported: run only through actions) ----------------------

const NONE = { tok: 0 as Tok, who: "none" as Who, src: "credentials" as Src };

const keyOfWho = (w: Who): "" | Key => (w === "none" ? "" : w);
const uidOfWho = (w: Who): 0 | 1 | 3 => (w === "u1" ? 1 : w === "u3" ? 3 : 0);
const tokOfKey = (k: Key): Tok =>
  k === "u1" ? sessOfKey.u1 : k === "u3" ? sessOfKey.u3 : sessOfKey.ca1;
const setKeyTok = (k: Key, t: Tok) => {
  if (k === "u1") sessOfKey.u1 = t;
  else if (k === "u3") sessOfKey.u3 = t;
  else sessOfKey.ca1 = t;
};
const srcOfKey = (k: Key): Src => (k === "u1" ? sessSrcU1 : k === "u3" ? "bridge" : "credentials");
const setKeySrc = (k: Key, s: Src) => {
  if (k === "u1") sessSrcU1 = s;
};
const clearQueries = () => {
  // useAccounts.ts:41-44 — cancel + remove every query entry; an unapplied
  // profile result becomes unappliable (colada discards a cancelled fetch)
  qState = "idle";
  qCap = NONE;
};

// starts one loginWithCredentials call (useAccounts.ts:13-15). The composable
// has no in-flight guard; the UI guards are per component (login.vue:46,
// SavedLoginAccounts.vue:17) and do not cover cross-component navigation.
const beginSlot = (): boolean => {
  if (nextTok >= 4) return false; // bound: at most 4 new session objects per run
  if (selectionSeq >= 5) return false; // bound: at most 5 selection starts per run
  if (!slotA.active) {
    selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5;
    slotA = { active: true, tok: (nextTok + 1) as Tok, doneOk: false, seq: selectionSeq };
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4;
    return true;
  }
  if (!slotB.active) {
    selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5;
    slotB = { active: true, tok: (nextTok + 1) as Tok, doneOk: false, seq: selectionSeq };
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4;
    return true;
  }
  return false; // a third concurrent login is outside the bound
};

// ---- actions ---------------------------------------------------------------

// signIn() start (useAccounts.ts:13-15) — also the selectAccount credentials
// branch (useAccounts.ts:47-50), which awaits signIn.
export const beginLogin = (_acct: Acct) => {
  beginSlot();
};

// the loginWithCredentials response (one await). On ok the whole synchronous
// tail of signIn (useAccounts.ts:16-38) runs as one atomic block:
// selectSession, rememberAccount, savedCredentials, clearQueries.
export const resolveLogin = (slot: 0 | 1, outcome: "okKnown" | "okUnknown" | "fail") => {
  const s = slot === 0 ? slotA : slotB;
  const o = slot === 0 ? slotB : slotA;
  if (!s.active) return;
  if (outcome === "fail") {
    // a rejected login leaves session/registry untouched (signIn's throw skips the tail)
    if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: false, seq: slotA.seq };
    else slotB = { active: false, tok: slotB.tok, doneOk: false, seq: slotB.seq };
    return;
  }
  if (s.seq !== selectionSeq) {
    // fixed useAccounts.ts: a newer signIn or cached selection started after
    // this one, so its completed login is discarded before any side effect
    if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: false, seq: slotA.seq };
    else slotB = { active: false, tok: slotB.tok, doneOk: false, seq: slotB.seq };
    return;
  }
  // environment mapping (server identity): a1 is user 1; okUnknown = the debug
  // server answered without a userId (loginWithCredentials returns
  // userId: undefined when the body lacks a number, debug/index.mjs:449)
  const who: Who = outcome === "okKnown" ? "u1" : "ca1";
  session = { tok: s.tok, who, src: "credentials" }; // selectSession(selected) — useAccounts.ts:21
  setKeyTok(who, s.tok); // rememberAccount: sessions[key] = login — useAccountRegistry.ts:54
  setKeySrc(who, "credentials"); // rememberAccount: source 'credentials', bridge branch not taken — :55
  hasCredA1 = true; // savedCredentials prepend+dedup — useAccounts.ts:34-37
  if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: true, seq: slotA.seq };
  else slotB = { active: false, tok: slotB.tok, doneOk: true, seq: slotB.seq };
  clearQueries(); // useAccounts.ts:38
  lastSelTok = s.tok;
  expiredAfter = false;
  // cross-component completion order: if the other login was initiated later,
  // finished ok earlier, and this older one completes last, the older one wins
  // the session — the user's newer action is silently overwritten.
  if (!o.active && o.doneOk && s.tok < o.tok) badLateWinner = true;
};

// selectAccount() cached branch (useAccounts.ts:52-55). The credentials branch
// is modeled by selectAccountCred below.
export const selectAccountCached = (key: Key) => {
  // useAccounts.ts:47-48: a saved credential routes to signIn instead
  if (hasCredA1 && key !== "u3") return;
  // useAccounts.ts:53: no cached session throws 登录信息已失效 — state-neutral
  if (tokOfKey(key) === 0) return;
  // SavedLoginAccounts.vue:17: the only caller skips the currently selected row
  if (keyOfWho(session.who) === key) return;
  if (selectionSeq >= 5) return; // bound: at most 5 selection starts per run
  selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5; // fixed: bump the ticket
  session = { tok: tokOfKey(key), who: key, src: srcOfKey(key) };
  clearQueries(); // useAccounts.ts:55
  lastSelTok = session.tok;
  expiredAfter = false;
};

// selectAccount() credentials branch start (useAccounts.ts:47-50)
export const selectAccountCred = (_acct: Acct) => {
  if (!hasCredA1) return;
  beginSlot();
};

// the profile query's fetch starts (useAccountProfile.ts:47-48): it captures
// the session value. A new fetch supersedes an unapplied result (colada
// replaces the entry's pendingCall / switches the entry on a key change).
export const beginProfileQuery = () => {
  qCap = session;
  qState = "idle";
};

// getAccountProfile resolves or the fetch fails (useAccountProfile.ts:49-54).
// The mismatch check throws when a known selected userId differs from the
// profile's; the result then never applies.
export const resolveProfileQuery = (outcome: "ok1" | "ok3" | "err") => {
  if (qState !== "idle") return;
  const pUid: 1 | 3 = outcome === "ok1" ? 1 : 3;
  const selUid = uidOfWho(qCap.who);
  if (outcome !== "err" && selUid !== 0 && selUid !== pUid) {
    qState = "err"; // useAccountProfile.ts:51-53 throw
    return;
  }
  // environment mapping (server identity, not a code guard): account a1's
  // profile is user 1, the device account's is user 3
  if (outcome !== "err") {
    if (qCap.who === "ca1" && pUid !== 1) return;
    if (qCap.who === "none" && pUid !== 3) return;
  }
  qState = outcome === "err" ? "err" : "ok";
  if (outcome !== "err") qUid = pUid;
};

// the watch callback (useAccountProfile.ts:58-64) fires → applyProfileResult
// (useAccountProfile.ts:21-40): identity guard, rememberAccount, and the
// userId fill for a selected session that had none.
export const applyProfile = () => {
  if (qState !== "ok") return;
  // useAccountProfile.ts:25 — result.selected !== sink.session
  if (qCap.tok !== session.tok || qCap.who !== session.who || qCap.src !== session.src) return;
  const pUid = qUid;
  const key: Key = pUid === 1 ? "u1" : "u3"; // `user:${profile.userId}` — :30
  const needsFill = qCap.who === "ca1"; // selected.userId undefined — :37
  if (nextTok + (needsFill ? 2 : 1) > 4) return; // bound: at most 4 new session objects per run
  const loginTok = (nextTok + 1) as Tok; // the fresh login object rememberAccount stores — :35
  nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4;
  setKeyTok(key, loginTok); // rememberAccount: sessions[key] = login — useAccountRegistry.ts:54
  setKeySrc(key, qCap.src); // login.source — useAccountProfile.ts:27,35
  if (qCap.src === "bridge") bridgeAccountKey = key; // rememberAccount bridge branch — :55
  if (needsFill) {
    // selectSession({ ...selected, userId: profile.userId, source }) — :38
    session = { tok: (nextTok + 1) as Tok, who: "u1", src: qCap.src };
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4;
    lastSelTok = session.tok;
    expiredAfter = false;
  }
  // property consequence: an applied result must target the current session's
  // account (identity passed, so the keys must agree)
  if (session.who !== "none" && keyOfWho(session.who) !== key) badStaleProfile = true;
  qState = "idle";
};

// a server rejection with errcode 31 reaches invalidateRejectedSession
// (api/client.ts:52-56): if (session.value) session.value = null — with no
// check of which token the rejected request used. kind = 'current' says the 31
// belongs to a request that used the current session's token; kind = 'stale'
// says it belongs to a request that used another session's token (a request
// launched before the latest selection: query functions ignore colada's abort
// signal, so cancelled queries' HTTP calls still complete, and calls outside
// colada are never cancelled at all).
export const expireSession = (kind: "current" | "stale") => {
  if (kind === "stale") return; // fixed invalidateRejectedSession: token mismatch spares the session
  if (session.who === "none") return;
  session = NONE;
  expiredAfter = true;
};

// ---- invariants ------------------------------------------------------------

// After every session-setting step the registry holds a login for the
// session's key: signIn remembers before/with the selection (useAccounts.ts:22-33),
// selectAccount reads the session out of the map (useAccounts.ts:52-54), and
// applyProfileResult remembers under the profile key before filling (useAccountProfile.ts:28-39).
export const registryConsistent = () =>
  session.who === "none" || tokOfKey(keyOfWho(session.who)) !== 0;

// bridgeAccountKey is only written together with the matching sessions entry
// (useAccountRegistry.ts:54-55), so the fallback key always resolves.
export const bridgeFallbackConsistent = () =>
  bridgeAccountKey === "" || tokOfKey(bridgeAccountKey) !== 0;

// The session is the last completed account selection, unless an errcode-31
// expiry followed it (docs/engineering/bridge-token-redesign.md; client.test.ts:78-93).
export const sessionMatchesLastSelection = () => expiredAfter || session.tok === lastSelTok;

// A profile result must only land on the account of the session it was
// captured for (useAccountProfile.ts:25 guard; the test "ignores a result from
// a session that is no longer selected", useAccountProfile.test.ts:20-33).
export const noStaleProfileApply = () => !badStaleProfile;

// An errcode 31 that belongs to another session's request must not clear the
// current session — invalidateRejectedSession has no token-identity guard, so
// the model records the defect when the code's unconditional null fires.
export const noStaleInvalidation = () => !badStaleExpiry;

// Once both concurrent logins completed, the latest-initiated successful login
// must own the session; an older one finishing last must not silently undo the
// newer selection (the per-component guards in login.vue:46 and
// SavedLoginAccounts.vue:17 exist to give each entry point exclusivity).
export const noLateWinner = () => !badLateWinner;
