// Model of the module-level AMap loader in apps/website/src/composables/useAMap.ts
// (loadAMap, lines 168-195) at commit 2e8bdfa.
//
// amapInstance and loadingPromise are module state shared by every useAMap()
// caller (MapCanvas, usePointAddress's reverseGeocode, useFenceEditor). The
// body of loadAMap runs synchronously up to `return loadingPromise`, so two
// calls in one tick cannot both pass the guards; the loader promise settles
// later, which is the part that can interleave with new calls. Modelled with
// beginLoad (the synchronous guard + loader-issue prefix) and resolveLoad
// (the .then/.finally settlement).
//
// envConfigured stands for the build-time VITE_AMAP_KEY/VITE_AMAP_SECURITY_CODE
// pair. It never changes at runtime, so it is an uninitialised state: the code
// must work from either starting point. With !envConfigured the real code
// throws its own 'AMap key is not configured' error before touching any state;
// an own throw changes nothing, so the modelled guard is a plain return.
//
// window.forceWebGL/_AMapSecurityConfig writes (useAMap.ts:177-178) are left
// out: they are window globals outside the checked state and are re-set on
// every load attempt, including retries.

let loaded = false // useAMap.ts:165 amapInstance.value !== null
let inFlight = false // useAMap.ts:166 loadingPromise !== null
let envConfigured: boolean // import.meta.env key pair (build-time constant)
let loaderCalls = 0 // loadAMapSdk(...) invocations
let loaderSettled = 0 // loader promises that settled
let loaderSuccesses = 0 // settlements whose .then ran

/**
 * Search bound, not a code guard: the real code retries without limit. States
 * with loaderCalls = 3 are generated and checked but not expanded.
 */
/** @constraint */
export const bounded = () => loaderCalls <= 2

// loadAMap() synchronous prefix (useAMap.ts:169-183)
export const beginLoad = () => {
  if (loaded) return // :170 return amapInstance.value
  if (inFlight) return // :171 return loadingPromise (join the in-flight load)
  if (!envConfigured) return // :175 throw 'AMap key is not configured' (own error, no state change)
  inFlight = true // :179 loadingPromise = loadAMapSdk(...).then(...).finally(...)
  loaderCalls += 1 // :179 the loader call itself
}

// Settlement of the loadingPromise chain (useAMap.ts:184-192). ok=false covers
// both a loader rejection and a .then callback failure (e.g. amap.Browser
// undefined): in both, amapInstance is never set and loadingPromise is cleared.
export const resolveLoad = (ok: boolean) => {
  if (!inFlight) return // nothing awaiting
  inFlight = false // :191 .finally(() => { loadingPromise = null })
  loaderSettled += 1
  if (ok) {
    loaded = true // :186 amapInstance.value = amap
    loaderSuccesses += 1
  }
}

// A second beginLoad while a loader call is unsettled must not issue another
// loader call (useAMap.ts:171 guard).
export const noConcurrentLoader = () => loaderCalls <= loaderSettled + 1

// amapInstance is only ever assigned inside the .then of a successful load
// (useAMap.ts:184-189).
export const loadedOnlyAfterSuccess = () => !loaded || loaderSuccesses >= 1

// Each beginLoad that passes the guards issues exactly one loader call, and a
// settled call leaves no phantom in-flight promise (useAMap.ts:179,191).
export const callsMatchFlight = () => loaderCalls === loaderSettled + (inFlight ? 1 : 0)
