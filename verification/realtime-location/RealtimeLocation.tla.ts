/**
 * RealtimeLocation — a TLA-ts model of
 * apps/website/src/composables/useRealtimeLocation.ts
 * at commit 2e8bdfa plus the four fixes this model found: poll and renew
 * continuations re-check their captured generation, every re-arm clears the
 * stored timer handle first, begin clears the old session's timers, and
 * start() resets the retry budgets.
 *
 * The composable is async: begin(), poll() and renew() each suspend at one
 * await and resume in a later microtask/task. In the real event loop another
 * user action (start/stop/visibilitychange) or a timer can run between the
 * await and the resumption, so this model splits each async function into
 * (1) the synchronous pre-await segment and (2) one exported "resolve" action
 * per response that carries the outcome. Timer expiries are exported "fire"
 * actions. The interleavings the model explores are exactly the ones the
 * single-threaded event loop allows.
 *
 * Faithfulness notes:
 * - The poll and renew continuations capture the generation and re-check it
 *   after the await, like begin(); pending get/renew responses are tagged
 *   'fresh' or 'stale' and re-tagged on every generation bump.
 * - `scheduleRenewal` clears the stored renew handle before arming, and the
 *   poll reschedule and retry arms clear the stored poll handle before arming;
 *   `beginBody` calls `clearTimers()` on entry, so reopens drop the previous
 *   session's timers. The model still counts armed handles instead of holding
 *   one, so a missing clear is visible as two armed handles.
 * - clearTimers clears only the two stored handles. The model pops the last
 *   pending handle per slot (the stored one); an orphan earlier in the list
 *   would stay armed, as in the real code.
 * - start() resets `startRetries` and `permissionWaitRetries` before beginning.
 * - `generation` (:245) is bumped by every begin() entry (:306) and by stop()
 *   (:363). Nothing else reads its numeric value — only equality against a
 *   begin's captured value — so each pending begin response is tagged
 *   'fresh' (captured == current) or 'stale', re-tagged on every bump. The
 *   `begins` counter stands in for the bump count and bounds the search.
 * - status, running, startRetries, permissionWaitRetries, point.time mirror
 *   the refs/variables 1:1. `point` is reduced to its time field (two fix
 *   times 0 and 1); latitude/longitude/coordType participate in no property.
 * - `session` (:240) and the clamped interval/time values are left out: all
 *   timer delays are abstracted to one fire action per handle, and no
 *   property reads the session numbers.
 * - refreshPermission (:296) is left out: it writes only the `permission`
 *   ref, which no guard or property reads; its generation guard has the same
 *   shape as begin's, which is modeled here. `permission` staleness is a
 *   UI-only concern.
 * - The three concrete sources (bridgeSource/debugLocationSource/
 *   browserLocationSource) are abstracted to the RealtimeLocationSource
 *   interface (:23-28): start resolves {ok, denied(1001), invalid(-1 non
 *   dialog), dialog-pending, timeout(null)}, get resolves {ok fix t=0, ok fix
 *   t=1, miss (null response or null fix — both only reschedule), denied,
 *   invalid}, stop is synchronous. 'miss' merges response===null (:279) and
 *   errcode 0 with a null/absent fix (:286-288) because the code behaves
 *   identically for both.
 * - immediate:true (:368) is covered by any trace that starts with startTap.
 * - onScopeDispose (:377) calls the same stop body as stopTap.
 */

type Status = 'idle' | 'starting' | 'tracking' | 'denied' | 'unsupported' | 'error'
type BeginStartOutcome = 'ok' | 'denied' | 'invalid' | 'dialog' | 'timeout'
type RenewOutcome = 'ok' | 'other'
type GetOutcome = 'ok0' | 'ok1' | 'miss' | 'denied' | 'invalid'
type Freshness = 'fresh' | 'stale'
type TimerKind = 'poll' | 'begin'

// ---- state ----
let hasSource: boolean // source !== null; never assigned (static per run)
let status: Status = 'idle' // status ref, useRealtimeLocation.ts:234
let running = false // :239
let startRetries = 0 // :243 (MAX_START_RETRIES = 3)
let permissionWaitRetries = 0 // :244 (MAX_PERMISSION_WAIT_RETRIES = 12)
let pointTime: null | 0 | 1 = null // point.value?.time, :235
let begins = 0 // instrument: begin entries ≙ generation bumps (:306, :363)
let freshStartOk = false // instrument: a begin-ok owns the current generation
let taps = 0 // instrument: user start() taps (:350-357)
let beginStarts: Freshness[] = [] // pending begin source.start responses, generation-tagged
let getPendings: Freshness[] = [] // pending poll source.get responses, generation-tagged
let renewStartPendings: Freshness[] = [] // pending renew source.start responses, generation-tagged
let pollTimers: TimerKind[] = [] // pending handles on the pollTimer slot (:241)
let renewTimers = 0 // pending renew setTimeout handles (:242)

// ---- helpers (run only inside an action) ----

// useRealtimeLocation.ts:259-263 — clearTimeout(renewTimer) then arm. The
// clear removes the stored (last-armed) handle; an older orphan would stay.
const scheduleRenewal = (): void => {
  if (renewTimers > 0) renewTimers = renewTimers - 1
  renewTimers = renewTimers + 1
}

// The stored pollTimer slot is the last-armed handle; clearTimeout removes it.
const clearStoredPoll = (): void => {
  if (pollTimers.length > 0) pollTimers = pollTimers.slice(0, pollTimers.length - 1)
}

// useRealtimeLocation.ts:247-252 — clears the two stored handles only.
const clearTimers = (): void => {
  clearStoredPoll()
  if (renewTimers > 0) renewTimers = renewTimers - 1
}

// useRealtimeLocation.ts:254-257 — clearTimers + source?.stop?.(); the
// source stop call is synchronous and side-effect free for this model.
const release = (): void => {
  clearTimers()
}

// begin()'s synchronous pre-await segment, useRealtimeLocation.ts:304-308.
const beginBody = (): void => {
  if (!running || !hasSource) return // :304
  clearTimers() // fixed begin(): drop the previous session's timers
  status = 'starting' // :305
  begins = begins + 1 // :306 current = ++generation
  freshStartOk = false // the bump invalidates the previous session's ok
  beginStarts = [...beginStarts.map((): Freshness => 'stale'), 'fresh'] // :308
  getPendings = getPendings.map((): Freshness => 'stale')
  renewStartPendings = renewStartPendings.map((): Freshness => 'stale')
}

// The halt path at :310-315 (response null) and :334-337 (retry budget gone):
// status = 'error'; running = false; release().
const haltError = (): void => {
  status = 'error'
  running = false
  release()
}

// The halt path at :316-321 (start 1001) and :280-284 (poll get 1001):
// status = 'denied'; running = false; release().
const haltDenied = (): void => {
  status = 'denied'
  running = false
  release()
}

// start()'s body, useRealtimeLocation.ts:350-358 (minus the tap counter).
const startBody = (): void => {
  if (!hasSource) {
    status = 'unsupported' // :352
    return
  }
  if (running) return // :355
  startRetries = 0 // fixed start(): fresh retry budget per session
  permissionWaitRetries = 0
  running = true // :356
  beginBody() // :357 void begin()
}

// stop()'s body, useRealtimeLocation.ts:360-366.
const stopBody = (): void => {
  if (!running) return // :361
  running = false // :362
  begins = begins + 1 // :363 generation += 1
  freshStartOk = false
  beginStarts = beginStarts.map((): Freshness => 'stale') // every pending begin is now stale
  getPendings = getPendings.map((): Freshness => 'stale')
  renewStartPendings = renewStartPendings.map((): Freshness => 'stale')
  release() // :364
  status = 'idle' // :365
}

// ---- actions ----

// User start() tap, useRealtimeLocation.ts:350-358.
export const startTap = (): void => {
  taps = taps + 1
  startBody()
}

// stop() tap or scope disposal, useRealtimeLocation.ts:360-366 / :377.
export const stopTap = (): void => {
  stopBody()
}

// visibilitychange to hidden, useRealtimeLocation.ts:370-372.
export const visibilityHidden = (): void => {
  stopBody()
}

// visibilitychange to visible, useRealtimeLocation.ts:373-375.
export const visibilityVisible = (): void => {
  if (status === 'denied' || status === 'unsupported') return
  if (running) return
  startBody()
}

// A pending begin source.start response arrives; outcome as listed above,
// i selects which of the (at most two) in-flight responses resolves.
// Maps the continuation at useRealtimeLocation.ts:309-348.
export const resolveBeginStart = (outcome: BeginStartOutcome, i: 0 | 1): void => {
  if (i >= beginStarts.length) return
  const fresh = beginStarts[i] === 'fresh'
  beginStarts = beginStarts.slice(0, i).concat(beginStarts.slice(i + 1))
  if (!running) return // :309
  if (!fresh) return // :309 current !== generation
  if (outcome === 'ok') {
    // :339-347 — session is reassigned here (values unmodeled)
    startRetries = 0
    permissionWaitRetries = 0
    freshStartOk = true
    status = 'tracking'
    scheduleRenewal() // :346
    getPendings = [...getPendings, 'fresh'] // :347 void poll() — its guard passes
    return
  }
  if (outcome === 'timeout') {
    haltError() // :310-315
    return
  }
  if (outcome === 'denied') {
    haltDenied() // :316-321
    return
  }
  if (outcome === 'dialog') {
    // :323-328 — errmsg contains 'permission request in progress'
    if (permissionWaitRetries < 12) {
      permissionWaitRetries = permissionWaitRetries + 1
      clearStoredPoll() // fixed: clearTimeout(pollTimer) before arming
      pollTimers = [...pollTimers, 'begin'] // :326 setTimeout(begin, interval*2)
      return
    }
  } else {
    // outcome 'invalid' — :329-333
    if (startRetries < 3) {
      startRetries = startRetries + 1
      clearStoredPoll() // fixed: clearTimeout(pollTimer) before arming
      pollTimers = [...pollTimers, 'begin'] // :331 setTimeout(begin, interval)
      return
    }
  }
  haltError() // :334-337
}

// A pending renew source.start response arrives ('other' = any non-ok
// response or the null fallback). Maps the continuation at
// useRealtimeLocation.ts:271-273.
export const resolveRenewStart = (outcome: RenewOutcome, i: 0 | 1): void => {
  if (i >= renewStartPendings.length) return
  const fresh = renewStartPendings[i] === 'fresh'
  renewStartPendings = renewStartPendings.slice(0, i).concat(renewStartPendings.slice(i + 1))
  if (!running || !fresh) return // fixed: running and captured generation check
  if (outcome === 'ok') scheduleRenewal() // :272-273
}

// A pending poll source.get response arrives. Maps the continuation at
// useRealtimeLocation.ts:278-293.
export const resolveGet = (outcome: GetOutcome, i: 0 | 1): void => {
  if (i >= getPendings.length) return
  const fresh = getPendings[i] === 'fresh'
  getPendings = getPendings.slice(0, i).concat(getPendings.slice(i + 1))
  if (!running || !fresh) return // fixed: running and captured generation check
  if (outcome === 'denied') {
    haltDenied() // :280-284
    return
  }
  if (outcome === 'invalid') {
    beginBody() // :290-291 void begin(); the poll loop does NOT reschedule
    return
  }
  // 'ok0' | 'ok1' | 'miss' — :285-288 then :293
  if (outcome === 'ok0' || outcome === 'ok1') {
    const t = outcome === 'ok1' ? 1 : 0
    if (pointTime === null || t >= pointTime) pointTime = t
  }
  clearStoredPoll() // fixed: clearTimeout(pollTimer) before arming
  pollTimers = [...pollTimers, 'poll'] // :293 setTimeout(poll, session.interval)
}

// A pending pollTimer-slot handle fires. 'poll' invokes poll's guard
// (:276), 'begin' invokes begin's guard (:304).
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

// A pending renew handle fires; renew()'s guard, useRealtimeLocation.ts:265.
export const fireRenewTimer = (): void => {
  if (renewTimers === 0) return
  renewTimers = renewTimers - 1
  if (running && status === 'tracking') renewStartPendings = [...renewStartPendings, 'fresh']
}

// ---- invariants ----

// Kickoff property "no tracking without a successful start": tracking is
// entered only by the ok branch of begin's continuation (:345), and any
// generation bump (begin entry or stop) both clears the marker and leaves
// tracking. Cited by the tests at useRealtimeLocation.test.ts:163 and :256.
export const noTrackingWithoutStartOk = (): boolean => status !== 'tracking' || freshStartOk

// At most one armed pollTimer-slot handle without a bug: within one session
// the chain holds at most one (poll reschedules only from its own
// continuation, begin retries replace their consumed predecessor). A second
// armed handle means a stale or orphaned reschedule created a duplicate loop.
export const singlePollTimer = (): boolean => pollTimers.length <= 1

// Same for the renew chain: scheduleRenewal is called once per begin-ok and
// once per renew-ok, each after the previous handle fired. A second armed
// handle means a stale renewal response or an orphaned handle doubled the
// chain.
export const singleRenewTimer = (): boolean => renewTimers <= 1

// Kickoff property "stop releases timers": while not running no timer may be
// armed — release() (:364, and every halt path) clears them and nothing
// re-arms without running. Cited by useRealtimeLocation.test.ts:343.
export const stoppedReleasesTimers = (): boolean =>
  running || (pollTimers.length === 0 && renewTimers === 0)

// A terminal status must not be produced while a fresh begin of the current
// generation is still unanswered: that only happens when a STALE poll
// response (which the code only guards with `running`, :278) halts the
// machine and kills the new session's unanswered start.
export const terminalHasNoPendingBegin = (): boolean =>
  (status !== 'denied' && status !== 'error') || beginStarts.every((f) => f !== 'fresh')

// Kickoff property "retries bounded": the retry counters only grow under
// their guards (:324, :329). Cited by useRealtimeLocation.test.ts:324.
export const retriesBounded = (): boolean =>
  startRetries <= 3 && permissionWaitRetries <= 12

// Kickoff property "denied/unsupported stays sticky per visibility rules":
// from 'denied' or 'unsupported', only an explicit user tap may move the
// machine back to starting/tracking (the visible handler excludes them,
// :373). Cited by useRealtimeLocation.test.ts:281.

/** @always */
export const deniedUnsupportedSticky = (before: { status: Status; taps: number }): boolean =>
  (before.status !== 'denied' && before.status !== 'unsupported') ||
  taps > before.taps ||
  (status !== 'starting' && status !== 'tracking')

// Kickoff property "point time never goes backwards": point is written only
// under the `fix.time >= point.time` guard (:288) and never cleared, so the
// stored time can only grow or stay.
/** @always */
export const pointTimeNeverDecreases = (before: { pointTime: null | 0 | 1 }): boolean =>
  pointTime === before.pointTime ||
  (before.pointTime === null && pointTime !== null) ||
  (pointTime !== null && before.pointTime !== null && pointTime >= before.pointTime)

/** @constraint */
export const small = (): boolean =>
  begins < 7 &&
  taps < 4 &&
  getPendings.length < 3 &&
  renewStartPendings.length < 3 &&
  renewTimers < 3 &&
  pollTimers.length < 4 &&
  beginStarts.length < 4
