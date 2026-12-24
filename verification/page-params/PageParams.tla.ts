// TLA-ts model of apps/website/src/composables/usePageParams.ts —
// createPageParamsStore() at commit 2e8bdfa.
//
// Faithful core: observe, schedule (batched microtask), start()'s pre-await
// begin, the fetch continuation (apply / error + finally with rerun and
// resolveIdle), reload. The native bridge is abstracted into one settle
// outcome per read (`fetchResolves`); see README for what is left out.
//
// Pages are 'a' | 'b'. The consumer names argument of observe collapses to one
// boolean: BASE names (theme/lang) are always added, extra names only add the
// `extra` slot. Native answer values collapse to 'v' / absent; each applied
// answer is tagged with the page it was read for (paramsFrom), which is model
// instrumentation, not store state.

type Page = 'a' | 'b'
type Value = 'v'

// fetchPageParams outcomes, mirroring how the real code classifies them
// (usePageParams.ts:59-89): ok = errcode 0 with values; invalid = unusable
// answer or a thrown non-PageParamsError; native = errcode != 0; unavailable =
// no bridge; timeout = no answer in time (a resolved-undefined answer included).
type OutcomeKind = 'ok' | 'invalid' | 'native' | 'unavailable' | 'timeout'

let observedPage: Page | undefined = undefined // observedPage (usePageParams.ts:128)
let status: 'pending' | 'ready' | 'error' = 'pending' // status (usePageParams.ts:125)
let errorReason: OutcomeKind | undefined = undefined // error.value?.reason (usePageParams.ts:126)
let paramsTheme: Value | undefined = undefined // params.value.theme (usePageParams.ts:124)
let paramsLang: Value | undefined = undefined // params.value.lang
let paramsFrom: Page | undefined = undefined // instrumentation: page whose answer produced params
let requestedTheme = false // requested.has('theme') (usePageParams.ts:129)
let requestedLang = false // requested.has('lang')
let requestedExtra = false // requested.has(...consumer names), collapsed
let fetchGeneration = 0 // fetchGeneration (usePageParams.ts:130)
let batched = false // batched (usePageParams.ts:131)
let inFlight = false // inFlight (usePageParams.ts:132)
let rerun = false // rerun (usePageParams.ts:133)
let pendingGen = 0 // readGeneration of the in-flight read (usePageParams.ts:178)
let pendingPage: Page = 'a' // page captured by the in-flight read (usePageParams.ts:175)
let pendingFresh = false // instrumentation: read began while reloadWaiters > 0
let reloadWaiters = 0 // idleWaiters.length (usePageParams.ts:134)

// ---------------------------------------------------------------------------
// Helpers (run only inside exported actions).

// retirePendingRead (usePageParams.ts:155-159)
const retirePendingRead = () => {
  fetchGeneration += 1
  inFlight = false
  rerun = false
  pendingFresh = false
}

// schedule (usePageParams.ts:161-172). The queued callback is the `microtask`
// action, so other actions can run between schedule and the read beginning.
const schedule = () => {
  if (inFlight) {
    rerun = true
    return
  }
  if (batched) return
  batched = true
}

// start() up to its first await (usePageParams.ts:174-181)
const beginRead = () => {
  if (observedPage === undefined) return
  fetchGeneration += 1
  pendingGen = fetchGeneration
  pendingPage = observedPage
  pendingFresh = reloadWaiters > 0
  status = 'pending'
  inFlight = true
}

// isCurrent (usePageParams.ts:210-212)
const isCurrent = (readGeneration: number, page: Page) =>
  readGeneration === fetchGeneration && page === observedPage

// resolveIdle (usePageParams.ts:220-224); every waiter resolves at once.
const resolveIdle = () => {
  reloadWaiters = 0
}

// ---------------------------------------------------------------------------
// Actions.

// observe (usePageParams.ts:136-153). `extra` collapses the names argument:
// false = [], true = any non-empty consumer names list.
export const observe = (page: Page, extra: boolean) => {
  let changed = false
  if (page !== observedPage) {
    retirePendingRead()
    observedPage = page
    paramsTheme = undefined
    paramsLang = undefined
    paramsFrom = undefined
    status = 'pending'
    errorReason = undefined
    requestedTheme = false
    requestedLang = false
    requestedExtra = false
    changed = true
  }
  if (!requestedTheme) {
    requestedTheme = true
    changed = true
  }
  if (!requestedLang) {
    requestedLang = true
    changed = true
  }
  if (extra && !requestedExtra) {
    requestedExtra = true
    changed = true
  }
  if (changed) schedule()
}

// the queued queueMicrotask callback (usePageParams.ts:168-171): it always
// runs once queued and re-reads the observed page and requested names as they
// are at that moment.
export const microtask = () => {
  if (!batched) return
  batched = false
  beginRead()
}

// fetchPageParams settles: the whole continuation of start() after its await
// (usePageParams.ts:182-207), including the finally block (usePageParams.ts:197-207).
// A retired read's continuation is a no-op in the real code (both isCurrent and
// the finally check fail), so it is modelled as this action's stutter.
export const fetchResolves = (
  kind: OutcomeKind,
  theme: Value | undefined,
  lang: Value | undefined,
) => {
  if (!inFlight) return
  if (isCurrent(pendingGen, pendingPage)) {
    if (kind === 'ok') {
      paramsTheme = theme
      paramsLang = lang
      paramsFrom = pendingPage
      status = 'ready'
      errorReason = undefined
    } else {
      errorReason = kind
      status = 'error'
    }
  }
  if (pendingGen === fetchGeneration) {
    inFlight = false
    if (rerun) {
      rerun = false
      beginRead()
    } else {
      resolveIdle()
    }
  }
}

// reload (usePageParams.ts:226-232): retire, push one idle waiter, schedule.
// Callers are the same-page fullPath watcher (usePageParams.ts:274-287) and
// page retry buttons through useAccountId; the model lets it run at any time.
export const reload = () => {
  if (observedPage === undefined) return
  retirePendingRead()
  reloadWaiters += 1
  schedule()
}

// ---------------------------------------------------------------------------
// Invariants.

// params/status/error always belong to the observed page: params were applied
// by a read whose generation and page were current, and a page change clears
// them before observedPage moves (usePageParams.ts:138-146).
export const paramsBelongToObservedPage = () =>
  (paramsTheme === undefined && paramsLang === undefined) || paramsFrom === observedPage

// a ready store was driven by some observed page (usePageParams.ts:184-189).
export const readyHasPage = () => (status === 'ready' ? observedPage !== undefined : true)

// the status and error slots agree (usePageParams.ts:184-196, 226-232).
export const errorSetOnlyWhenFailed = () => status !== 'error' || errorReason !== undefined
export const readyClearsError = () => status !== 'ready' || errorReason === undefined

// structural facts the code's control flow implies:
export const inFlightMatchesPending = () =>
  !inFlight || (pendingGen === fetchGeneration && pendingPage === observedPage)
export const batchedNotInFlight = () => !batched || !inFlight
export const rerunNeedsInFlight = () => !rerun || inFlight
export const waitersNeedPage = () => reloadWaiters === 0 || observedPage !== undefined

/** @always */
export const reloadResolvesAfterFreshRead = (before: { reloadWaiters: number }) =>
  !(before.reloadWaiters > 0 && reloadWaiters === 0) || pendingFresh

// bounds the search (not a claim about the code): at most three read cycles.
/** @constraint */
export const bounded = () => fetchGeneration <= 6 && pendingGen <= 6 && reloadWaiters <= 2
