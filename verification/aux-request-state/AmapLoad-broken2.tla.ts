let loaded = false
let inFlight = false
let envConfigured!: boolean
let loaderCalls = 0
let loaderSettled = 0
let loaderSuccesses = 0

/** @constraint */
export const bounded = () => loaderCalls <= 2

export const beginLoad = () => {
  if (loaded) return
  if (inFlight) return
  if (!envConfigured) return
  inFlight = true
  loaderCalls += 1
}

export const resolveLoad = (ok: boolean) => {
  if (!inFlight) return
  inFlight = false
  loaderSettled += 1
  {
    loaded = true
    if (ok) loaderSuccesses += 1
  }
}

export const noConcurrentLoader = () => loaderCalls <= loaderSettled + 1

export const loadedOnlyAfterSuccess = () => !loaded || loaderSuccesses >= 1

export const callsMatchFlight = () => loaderCalls === loaderSettled + (inFlight ? 1 : 0)
