// Model of apps/website/src/composables/usePointAddress.ts at commit 2e8bdfa.
//
// usePointAddress keeps per-instance state: an address text, a pending flag, a
// point-keyed cache and a monotonic request counter. load() mutates the counter,
// cache-hit state and pending flag synchronously, then awaits reverseGeocode;
// the post-await continuation re-checks the counter before touching address.
// TLA-ts runs an async function as one atomic step, so the await boundary is
// modelled explicitly: beginLoad is the synchronous prefix of load() and
// resolveLoad is its post-await continuation, and clear/clearCache run between
// them exactly as the UI event handlers can.
//
// Points are abstracted to two distinct values "p1" and "p2"; resolved address
// texts to the non-empty literals "a" and "b" (reverseGeocode only resolves
// truthy addresses); "" is the empty/absent sentinel.
//
// Line references are to usePointAddress.ts.

let request = 0 // usePointAddress.ts:9   `let request = 0`
let address: "" | "a" | "b" = "" // usePointAddress.ts:6   address shallowRef
let pending = false // usePointAddress.ts:7   pending shallowRef
let c1: "" | "a" | "b" = "" // usePointAddress.ts:8   cache entry for point p1 ("" = absent)
let c2: "" | "a" | "b" = "" // cache entry for point p2
let f1: null | "p1" | "p2" = null // in-flight load whose current === 1: its point
let f2: null | "p1" | "p2" = null // in-flight load whose current === 2
let f3: null | "p1" | "p2" = null // in-flight load whose current === 3 (bound truncation)
let writtenBy: number = 0 // MODEL ONLY: request number whose outcome address reflects

/**
 * Search bound, not a code guard: the real counter is unbounded. States with
 * request = 3 (one bump past the bound) are still generated and checked, but
 * not expanded, so behaviours are truncated after the third counter bump.
 */
/** @constraint */
export const bounded = () => request <= 2

const flightAt = (c: number) => (c === 1 ? f1 : c === 2 ? f2 : f3)

// load(point) synchronous prefix (usePointAddress.ts:11-21)
export const beginLoad = (point: "p1" | "p2") => {
  request += 1 // :12 const current = ++request
  if (point === "p1" ? c1 !== "" : c2 !== "") {
    address = point === "p1" ? c1 : c2 // :16 address.value = cached
    pending = false // :17 pending.value = false
    writtenBy = request // MODEL ONLY: address now reflects this load
    return
  }
  address = "" // :20 address.value = ''
  pending = true // :21 pending.value = true
  if (request === 1) f1 = point // MODEL ONLY: the await is now in flight
  else if (request === 2) f2 = point
  else f3 = point
}

// load(point) post-await continuation (usePointAddress.ts:22-32). `text` is the
// resolved address, `ok` is false for a rejected reverseGeocode. Each awaited
// request resumes exactly once, and clear()/beginLoad may run first.
export const resolveLoad = (c: 1 | 2 | 3, ok: boolean, text: "a" | "b") => {
  const f = flightAt(c)
  if (f === null) return // no request with this current is awaiting
  if (c === 1) f1 = null
  else if (c === 2) f2 = null
  else f3 = null
  if (!ok) {
    if (c !== request) return // :29 stale failure returns before clearing
    address = "" // :30 address.value = ''
    pending = false // :31 pending.value = false
    writtenBy = c // MODEL ONLY: address now reflects this outcome
    return
  }
  if (f === "p1") c1 = text // :24 cache.set(key, text) — written even when stale
  else c2 = text
  if (c !== request) return // :25 stale success returns after caching
  address = text // :26 address.value = text
  pending = false // :27 pending.value = false
  writtenBy = c // MODEL ONLY: address now reflects this outcome
}

// clear() (usePointAddress.ts:35-39): bumps the counter, clears the view, keeps the cache
export const clear = () => {
  request += 1 // :36
  address = "" // :37
  pending = false // :38
  writtenBy = 0 // MODEL ONLY
}

// clearCache() (usePointAddress.ts:41-43): only empties the cache
export const clearCache = () => {
  c1 = "" // :42
  c2 = "" // :42
}

// The address text always belongs to the latest issued request: every write
// happens under a cache-hit load or a non-stale resolution, both of which set
// writtenBy to the request current at that moment, and every counter bump is
// accompanied by either an empty address or such a write. Guards against a
// stale resolveLoad overwriting a newer result (usePointAddress.ts:25,29).
export const addressMatchesLatest = () => address === "" || writtenBy === request

// pending is exactly "a request with the current counter value is awaiting":
// the miss path sets both together; every pending=false write either bumps the
// counter (cache hit, clear) or settles that flight (fresh resolve).
export const pendingMatchesFlight = () =>
  pending === ((request === 1 ? f1 : request === 2 ? f2 : f3) !== null)

// While loading, the view shows no leftover address: address is only written
// together with pending = false (cache hit, fresh resolve, clear).
export const pendingImpliesEmptyAddress = () => !pending || address === ""
