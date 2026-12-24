type Page = 'a' | 'b'
type Value = 'v'

type OutcomeKind = 'ok' | 'invalid' | 'native' | 'unavailable' | 'timeout'

let observedPage: Page | undefined = undefined
let status: 'pending' | 'ready' | 'error' = 'pending'
let errorReason: OutcomeKind | undefined = undefined
let paramsTheme: Value | undefined = undefined
let paramsLang: Value | undefined = undefined
let paramsFrom: Page | undefined = undefined
let requestedTheme = false
let requestedLang = false
let requestedExtra = false
let fetchGeneration = 0
let batched = false
let inFlight = false
let rerun = false
let pendingGen = 0
let pendingPage: Page = 'a'
let pendingFresh = false
let reloadWaiters = 0

const retirePendingRead = () => {
  fetchGeneration += 1
  inFlight = false
  rerun = false
  pendingFresh = false
}

const schedule = () => {
  if (inFlight) {
    rerun = true
    return
  }
  if (batched) return
  batched = true
}

const beginRead = () => {
  if (observedPage === undefined) return
  fetchGeneration += 1
  pendingGen = fetchGeneration
  pendingPage = observedPage
  pendingFresh = reloadWaiters > 0
  status = 'pending'
  inFlight = true
}

const isCurrent = (readGeneration: number, page: Page) =>
  readGeneration === fetchGeneration && page === observedPage

const resolveIdle = () => {
  reloadWaiters = 0
}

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

export const microtask = () => {
  if (!batched) return
  batched = false
  beginRead()
}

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

export const reload = () => {
  if (observedPage === undefined) return
  retirePendingRead()
  reloadWaiters += 1
  schedule()
}

export const paramsBelongToObservedPage = () =>
  (paramsTheme === undefined && paramsLang === undefined) || paramsFrom === observedPage

export const readyHasPage = () => (status === 'ready' ? observedPage !== undefined : true)

export const errorSetOnlyWhenFailed = () => status !== 'error' || errorReason !== undefined
export const readyClearsError = () => status !== 'ready' || errorReason === undefined

export const inFlightMatchesPending = () =>
  !inFlight || (pendingGen === fetchGeneration && pendingPage === observedPage)
export const batchedNotInFlight = () => !batched || !inFlight
export const rerunNeedsInFlight = () => !rerun || inFlight
export const waitersNeedPage = () => reloadWaiters === 0 || observedPage !== undefined

/** @always */
export const reloadResolvesAfterFreshRead = (before: { reloadWaiters: number }) =>
  !(before.reloadWaiters > 0 && reloadWaiters === 0) || pendingFresh

/** @constraint */
export const bounded = () => fetchGeneration <= 6 && pendingGen <= 6 && reloadWaiters <= 2
