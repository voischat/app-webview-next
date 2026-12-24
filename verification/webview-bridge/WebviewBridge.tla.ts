/**
 * A TLA-ts model of apps/website/src/composables/useWebviewBridge.ts at commit
 * 2e8bdfa: the `mirrored()` debug-capture coalescing buffer and the
 * `whenWebviewBridge()` single-flight promise.
 *
 * The composable is DOM-bound (CustomEvent dispatch, addEventListener), so the
 * model is a hand-verified mirror of its control flow; every action cites the
 * code lines it mirrors. Receive events are identified by their coalescing key
 * `JSON.stringify([protocol, data])` — only key equality matters, so the model
 * uses two abstract keys "A" and "B".
 *
 * State (mirrored's closure, useWebviewBridge.ts:19-22):
 *   pendingKey/pendingEvent -> pendingKey ("A" | "B" | null); the event object
 *     always matches pendingKey, so one variable carries both.
 *   pendingCount            -> pendingCount (1..3)
 *   pendingTimer !== null   -> timerArmed
 *
 * Shadow counters record what the buffer would have emitted, so the
 * invariants can prove every receive event is either shown on its own
 * immediate line, counted into a later merged line, or still held in the
 * pending group. The append-only log window keeps emitted-line order.
 */

// ---------------------------------------------------------------------------
// mirrored() closure state — useWebviewBridge.ts:19-22
// ---------------------------------------------------------------------------
let pendingKey: "A" | "B" | null = null
let pendingCount: 1 | 2 | 3 = 1
let timerArmed = false // pendingTimer !== null

// Shadow accounting of emitted debug receive lines, per key.
let arrivedA = 0 // receive events fed with key A
let arrivedB = 0
let immLinesA = 0 // immediate repeatCount=1 lines for A
let immLinesB = 0
let mergedNewA = 0 // sum of (repeatCount - 1) over merged lines for A
let mergedNewB = 0
let mergedLinesA = 0 // number of merged lines for A
let mergedLinesB = 0

// Append-only emission log window (capacity 4). Empty string = unused slot.
let log = { s0: "", s1: "", s2: "", s3: "", n: 0 }

// Model bounds on environment event counts.
let pagehideSeen = 0
let sendLines = 0

// ---------------------------------------------------------------------------
// whenWebviewBridge state — useWebviewBridge.ts:8-9, 106-114
// ---------------------------------------------------------------------------
let whenPending = false // module `pending` is non-null
let libReady = false // the bridge library has delivered (readyBridge)
let bridge: "none" | "raw" | "wrapped" = "none" // module `bridge`
let bridgeSets = 0 // times the module `bridge` was assigned
let debugMode: boolean // isWebviewDebug() at delivery time (useWebviewDebug.ts:4-6)

// appendLog mirrors emitBridgeDebugEvent's ordering effect only: each emitted
// debug line lands at the end of the window. When the window is full the
// emission still happened (the shadow counters above recorded it), only the
// token is no longer kept.
const appendLog = (token: "iA" | "iB" | "mA" | "mB" | "S") => {
  if (log.n === 0) log = { s0: token, s1: "", s2: "", s3: "", n: 1 }
  else if (log.n === 1) log = { s0: log.s0, s1: token, s2: "", s3: "", n: 2 }
  else if (log.n === 2) log = { s0: log.s0, s1: log.s1, s2: token, s3: "", n: 3 }
  else if (log.n === 3) log = { s0: log.s0, s1: log.s1, s2: log.s2, s3: token, n: 4 }
}

// flushPending mirrors emitPendingMerged — useWebviewBridge.ts:28-37. It emits
// one merged line only when a pending event exists and more than one identical
// receive has accumulated; then it always resets the count and clears the
// timer. pendingKey survives (only pagehide nulls it).
const flushPending = () => {
  if (pendingKey !== null && pendingCount > 1) {
    if (pendingKey === "A") {
      mergedNewA += pendingCount - 1
      mergedLinesA += 1
      appendLog("mA")
    } else {
      mergedNewB += pendingCount - 1
      mergedLinesB += 1
      appendLog("mB")
    }
  }
  pendingCount = 1
  timerArmed = false
}

// emitReceive's different-key branch — useWebviewBridge.ts:39-51 (branch
// condition at line 41). Flush the pending group first, then start a new
// pending group for this event and emit its immediate line.
export const receiveDifferentKey = (key: "A" | "B") => {
  if (pendingKey === key) return // this action models the other branch only
  if (key === "A" ? arrivedA >= 3 : arrivedB >= 3) return // model bound: 3 arrivals per key
  flushPending() // useWebviewBridge.ts:46
  pendingKey = key // useWebviewBridge.ts:47-48
  pendingCount = 1 // useWebviewBridge.ts:49
  if (key === "A") {
    arrivedA += 1
    immLinesA += 1
    appendLog("iA") // useWebviewBridge.ts:50
  } else {
    arrivedB += 1
    immLinesB += 1
    appendLog("iB")
  }
}

// emitReceive's same-key branch — useWebviewBridge.ts:41-44. The repeat only
// bumps the count and arms the one-shot timer when none is pending; nothing
// is emitted now.
export const receiveSameKey = (key: "A" | "B") => {
  if (pendingKey !== key) return // this action models the other branch only
  if (key === "A" ? arrivedA >= 3 : arrivedB >= 3) return // model bound
  if (key === "A") arrivedA += 1
  else arrivedB += 1
  pendingCount += 1 // useWebviewBridge.ts:42
  if (!timerArmed) timerArmed = true // useWebviewBridge.ts:43
}

// The setTimeout(emitPendingMerged, repeatMs) callback — useWebviewBridge.ts:43
// running emitPendingMerged at useWebviewBridge.ts:28-37. One-shot; cleared by
// every flush, so a fire can only happen while a repeat group is pending.
export const timerFires = () => {
  if (!timerArmed) return
  flushPending()
}

// The pagehide listener — useWebviewBridge.ts:53-57: flush, then drop the
// pending group entirely. Real pagehide can fire more than once (bfcache
// round-trips), so it stays a repeatable environment action.
export const pagehide = () => {
  if (pagehideSeen >= 2) return // model bound
  flushPending() // useWebviewBridge.ts:54
  pendingKey = null // useWebviewBridge.ts:55-56
  pagehideSeen += 1
}

// The send wrapper's debug line — useWebviewBridge.ts:59-62 (and the request
// wrapper's send line at :64-65). Send lines never touch the pending group,
// which is why they never coalesce; they can interleave anywhere.
export const sendDebugLine = () => {
  if (sendLines >= 2) return // model bound
  sendLines += 1
  appendLog("S")
}

// whenWebviewBridge — useWebviewBridge.ts:106-114. The whole call is one
// atomic step: `pending ??= new Promise(...)` runs the executor synchronously,
// which registers the onBridgeReady callback; when the library already
// delivered, that callback runs inside the same step.
export const callWhenWebviewBridge = () => {
  if (whenPending) return // pending ??= keeps the first promise
  whenPending = true
  if (libReady) {
    // onBridgeReady's synchronous fast path (ready.ts deliver already ran).
    bridge = debugMode ? "wrapped" : "raw" // useWebviewBridge.ts:109
    bridgeSets += 1
  }
  // otherwise the listener waits for bridgeDelivers
}

// The library's one-shot deliver — @vois/webview-bridge ready.ts (deliver runs
// once per page; readyListeners are spliced after delivery).
export const bridgeDelivers = () => {
  if (libReady) return
  libReady = true
  if (whenPending) {
    bridge = debugMode ? "wrapped" : "raw" // useWebviewBridge.ts:109
    bridgeSets += 1
  }
}

// ---------------------------------------------------------------------------
// Invariants — pure reads of the state above.
// ---------------------------------------------------------------------------

// Every receive event is accounted for exactly once: shown by an immediate
// line, counted into a later merged line (mergedNew counts repeatCount - 1
// because the merged line's first slot is the already-shown pending event),
// or still held in the pending group. At every state the three buckets must
// equal the arrivals. This is the "no receive event lost / no double emit"
// property; test 1-3 of useWebviewBridge.test.ts pin single cases of it.
export const noArrivalLost = () =>
  arrivedA === immLinesA + mergedNewA + (pendingKey === "A" ? pendingCount - 1 : 0) &&
  arrivedB === immLinesB + mergedNewB + (pendingKey === "B" ? pendingCount - 1 : 0)

// Each coalesced run emits merged lines with repeatCount > 1 only: a merged
// line always covers at least one new arrival, so the number of merged lines
// never exceeds the new arrivals they covered.
export const mergedLinesCarryRepeats = () =>
  (mergedLinesA === 0 || mergedNewA >= mergedLinesA) &&
  (mergedLinesB === 0 || mergedNewB >= mergedLinesB)

// The first emission that mentions a key is always that key's immediate line:
// a run starts with the immediate line, so a merged line can never be the
// first mention of its key in the recorded window.
export const firstMentionIsImmediate = () => {
  for (let i = 0; i < log.n; i++) {
    const t = i === 0 ? log.s0 : i === 1 ? log.s1 : i === 2 ? log.s2 : log.s3
    if (t === "mA" || t === "mB") return false
    if (t === "iA" || t === "iB") return true
  }
  return true
}

// Flush-before-next-immediate ordering (useWebviewBridge.ts:46 before :47-50):
// a different key's immediate line is never followed directly by the previous
// key's merged line, because the flush runs before the new immediate line and
// both happen inside one synchronous call.
export const flushPrecedesNextImmediate = () =>
  !((log.s0 === "iA" && log.s1 === "mB") || (log.s0 === "iB" && log.s1 === "mA")) &&
  !((log.s1 === "iA" && log.s2 === "mB") || (log.s1 === "iB" && log.s2 === "mA")) &&
  !((log.s2 === "iA" && log.s3 === "mB") || (log.s2 === "iB" && log.s3 === "mA"))

// The pending group's shape matches how the code maintains it: a repeat count
// above 1 can only exist while a pending event exists and its timer is armed,
// and an armed timer can only exist for a pending repeat group
// (useWebviewBridge.ts:29, 42-43).
export const pendingGroupSane = () =>
  (pendingCount > 1 ? pendingKey !== null && timerArmed : true) &&
  (timerArmed ? pendingKey !== null && pendingCount > 1 : true)

// whenWebviewBridge resolves at most once: the module `bridge` is assigned by
// either the synchronous fast path or the delivery, never both, because
// `pending ??=` latches after the first call.
export const bridgeResolvesOnce = () => bridgeSets <= 1

// The mirrored wrapper attaches only in debug mode and the raw bridge only
// outside it (useWebviewBridge.ts:109).
export const bridgeAttachMatchesDebug = () =>
  (bridge !== "wrapped" || debugMode) && (bridge !== "raw" || !debugMode)

// The promise resolves exactly when both the caller registered and the
// library delivered — a pending promise with a delivered library, or a
// resolved one without both, would be a single-flight or ordering defect.
export const bridgeConsistent = () => (bridge !== "none") === (whenPending && libReady)

// Search bound: at most 4 receive events per run (per-key cap of 3 is enforced
// inside the receive actions). All interleavings within the bound are explored.
/** @constraint */
export const arrivalsBounded = () => arrivedA + arrivedB < 5
