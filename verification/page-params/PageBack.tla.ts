// TLA-ts model of apps/website/src/composables/usePageBack.ts at commit
// 2e8bdfa plus the session URL fix: markSessionStart's sessionStorage carry-over
// and goBack's depth rules, inside one browser tab that may host two H5
// documents. The model found a stale sessionStart across same-tab document
// loads (screenStaysInOwnSession below); the stored mark now carries the
// document URL and is refreshed on every router navigation.
//
// History model: entry i has `owned` (vue-router wrote {back, position} into
// its state) and `back` (its state's back field is non-null). For owned
// entries the state's position equals the entry index, which is what the real
// code reads through historyDepth's `position - sessionStart`. Host entries
// (owned=false) parse to depth 0, matching historyDepth on a state without
// router fields. Router-owned boot entries (back=null) parse to depth 0 too,
// matching the `back == null` branch.
//
// markSessionStart is folded together with vue-router's boot replaceState
// (createRouter runs before markSessionStart in main.ts:21-26), which writes
// the entry index into the state, so historyPosition(current) === pos.
//
// The `stored` variable is sessionStorage[page-back-session-start]. It is only
// read through `stored ?? pos`, exactly like usePageBack.ts:31-42.

type Entry = { owned: boolean; back: boolean }

let hist: Entry[] = [{ owned: false, back: false }] // the tab's history entries; index 0 is the first host entry
let pos = 0 // index of the current entry
let sessionStart = 0 // module `sessionStart` in usePageBack.ts:29
let stored: number | undefined = undefined // sessionStorage[SESSION_START_KEY]
let url: 'a' | 'b' = 'a' // current document URL bucket
let storedUrl: 'none' | 'a' | 'b' = 'none' // sessionStorage[SESSION_URL_KEY]
let trueStart = 0 // instrumentation: boot entry index of the document that owns the screen now
let lastReloadOk = true // instrumentation: the last reload kept sessionStart === trueStart
let closePageCalls = 0 // closePage() sends (close-page-bridge.ts:5-7)

// historyDepth (usePageBack.ts:18-25) specialised to an entry index.
const depthAt = (i: number) =>
  hist[i] !== undefined && hist[i].owned && hist[i].back ? Math.max(0, i - sessionStart) : 0

// The depth the CURRENT document's session implies — what goBack's clamp is
// for. Not store state of the real code; instrumentation for the invariant.
const trueDepthAt = (i: number) =>
  hist[i] !== undefined && hist[i].owned && hist[i].back ? Math.max(0, i - trueStart) : 0

// ---------------------------------------------------------------------------
// Actions.

// markSessionStart (usePageBack.ts:39-42) on a fresh or reloaded document.
// Router boot (main.ts:21) has already replaceState'd the current entry with
// {back: null, position: pos}, so the entry becomes router-owned with no back
// and historyPosition() reads `pos`.
export const boot = () => {
  const entry = hist[pos]
  if (entry !== undefined && entry.owned) return
  hist = hist.map((entry, i) => (i === pos ? { owned: true, back: false } : entry))
  const reusable = stored !== undefined && (storedUrl === 'none' || storedUrl === url)
  sessionStart = reusable ? stored : pos
  stored = sessionStart
  storedUrl = url
  trueStart = pos
}

// A reload of the current document entry: history.state survives, so the
// entry stays owned as it was, sessionStorage persists, and the URL matches
// the stored one. The stored start is reused.
export const reload = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  const reusable = stored !== undefined && (storedUrl === 'none' || storedUrl === url)
  sessionStart = reusable ? stored : pos
  stored = sessionStart
  storedUrl = url
  lastReloadOk = sessionStart === trueStart
}

// A host (location.assign-style) load of a second H5 URL into the same tab:
// a fresh document whose sessionStorage still carries the previous
// document's stored start. This is the env event the carry-over depends on.
export const hostReusesTab = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  hist = [...hist, { owned: false, back: false }]
  pos = hist.length - 1
  url = url === 'a' ? 'b' : 'a'
}

// An in-document router push (vue-router writes back + position + 1).
export const routerPush = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  hist = [...hist, { owned: true, back: true }]
  pos = hist.length - 1
  url = url === 'a' ? 'b' : 'a'
  storedUrl = url // main.ts router.afterEach calls rememberSessionLocation
}

// goBack (usePageBack.ts:47-56); count is the caller's steps argument
// (every real caller passes 1 or 2, groups/[groupId].vue:172).
export const goBack = (count: 1 | 2) => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  const depth = depthAt(pos)
  if (depth === 0) {
    closePageCalls += 1
    return
  }
  pos = pos - Math.min(count, depth)
}

// ---------------------------------------------------------------------------
// Invariants.

// The screen never lands on an entry that belongs to a previous document's
// session. This is the rule sessionStart exists to enforce; a stale
// sessionStorage value breaks it when a second document boots in the tab.
export const screenStaysInOwnSession = () => pos >= trueStart

// A reload keeps counting this document's pages (sessionStart === trueStart).
export const reloadsKeepSession = () => lastReloadOk

// goBack only closes when this document's depth is exhausted, and otherwise
// pops at most that depth.

/** @always */
export const closeOnlyWhenDepthSpent = (before: {
  closePageCalls: number
  hist: Entry[]
  pos: number
  sessionStart: number
}) => {
  if (closePageCalls !== before.closePageCalls + 1) return true
  const entry = before.hist[before.pos]
  const depth =
    entry !== undefined && entry.owned && entry.back
      ? Math.max(0, before.pos - before.sessionStart)
      : 0
  return depth === 0
}

/** @always */
export const goBackNeverOverPops = (before: { hist: Entry[]; pos: number; sessionStart: number }) => {
  const entry = before.hist[before.pos]
  const depth =
    entry !== undefined && entry.owned && entry.back
      ? Math.max(0, before.pos - before.sessionStart)
      : 0
  return pos >= before.pos - Math.min(2, depth)
}

// bounds the search (not a claim about the code): at most two boots, one
// host reuse, and three closes.
/** @constraint */
export const bounded = () =>
  hist.length <= 3 && closePageCalls <= 3 && trueStart <= 2 && sessionStart <= 2
