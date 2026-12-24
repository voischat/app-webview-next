// Model of the bounded retry chain inside reverseGeocode in
// apps/website/src/composables/useAMap.ts (lines 197-221) at commit 2e8bdfa.
//
// The chain runs at most five geocoder callbacks; between failed attempts it
// sleeps retryBaseMs * 2 ** (attempt - 1), so cumulative backoff before an
// attempt is 0, 800, 2400, 5600 or 12000 ms. A success resolves the promise at
// any attempt; the fifth failure throws lastError with no further sleep
// (useAMap.test.ts:25-38 drives this chain with fake timers).
//
// A geocoder callback that never fires is outside this model: the promise
// would stay pending forever and the model has no step to represent it (the
// real code has no timeout around getAddress either).

let attempt: number = 1 // useAMap.ts:203 loop variable, 1..5
let settled: "pending" | "resolved" | "rejected" = "pending" // promise state
let waitedMs: 0 | 800 | 2400 | 5600 | 12000 = 0 // cumulative backoff slept so far

// One geocoder.getAddress callback fired with a usable address
// (useAMap.ts:205-211 resolve branch).
export const attemptSucceeds = () => {
  if (settled !== "pending") return
  if (attempt > 5) return
  settled = "resolved"
}

// One geocoder.getAddress callback fired with a failure, or the callback
// threw (useAMap.ts:212-218 catch).
export const attemptFails = () => {
  if (settled !== "pending") return
  if (attempt > 5) return
  if (attempt === 1) waitedMs = 800 // :216 sleep retryBaseMs * 2 ** 0
  else if (attempt === 2) waitedMs = 2400 // :216 sleep 800 * 2 ** 1
  else if (attempt === 3) waitedMs = 5600 // :216 sleep 800 * 2 ** 2
  else if (attempt === 4) waitedMs = 12000 // :216 sleep 800 * 2 ** 3
  else {
    settled = "rejected" // :220 throw lastError after the 5th failure
    return
  }
  attempt += 1
}

// The chain only rejects after sleeping the full 800+1600+3200+6400 = 12000 ms
// backoff: the fifth failure must not sleep, and no earlier failure may reject.
export const rejectsAfterFullBackoff = () => settled !== "rejected" || waitedMs === 12000

// A success resolves within the five attempts, never after exhaustion.
export const resolvesBeforeExhaustion = () => settled !== "resolved" || attempt <= 5

// The chain is bounded at five attempts.
export const chainBounded = () => attempt <= 5
