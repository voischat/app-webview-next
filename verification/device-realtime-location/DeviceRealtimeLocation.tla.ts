let curDev: 1 | 2 = 1
let knownDev: 1 | 2 = 1
let qStatus: 'pending' | 'success' | 'error' = 'pending'
let qData: 0 | 1 = 0
type CacheCell = 0 | 1 | 2 | 3
type Cache = { 1: CacheCell; 2: CacheCell }
let cache: Cache = { 1: 0, 2: 0 }
let autoRf: 0 | 1 = 1
let pollRf: 0 | 1 | 2 = 0
let refreshRf: 0 | 1 | 2 = 0
let fbWatch: 0 | 1 | 2 = 0
let fbRefresh: 0 | 1 | 2 = 0
let fallbackFix: 0 | 1 = 0
let fallbackDev: 0 | 1 = 0
let lastFix: 0 | 1 | 2 = 0
let visible: boolean = true
let fallbackWhileFine: boolean = false

function encodeCache(status: 'pending' | 'success' | 'error', data: 0 | 1): 0 | 1 | 2 | 3 {
  if (status === 'pending') return 0
  if (status === 'error') return 3
  return data === 1 ? 1 : 2
}

function watchApply(): void {
  if (curDev !== knownDev) {
    knownDev = curDev
    fallbackDev = 0
    fallbackFix = 0
    lastFix = qData === 1 ? 1 : 0
    return
  }

  const fix = qData === 1 ? 1 : qStatus === 'error' ? fallbackFix : 0
  if (fix === 1) lastFix = 1

  if (qStatus !== 'error' || fallbackDev === 1) return
  fallbackDev = 1
  if (qStatus !== 'error') fallbackWhileFine = true
  fbWatch = curDev
}

export const setDevice = (d: 1 | 2) => {
  if (d === curDev) return

  cache[curDev] = encodeCache(qStatus, qData)
  curDev = d

  qStatus = cache[d] === 0 ? 'pending' : cache[d] === 3 ? 'error' : 'success'
  qData = cache[d] === 1 ? 1 : 0
  autoRf = cache[d] === 0 || cache[d] === 3 ? 1 : 0
  watchApply()
}

export const realtimeOk = (f: 0 | 1) => {
  if (autoRf === 0) return
  autoRf = 0
  qStatus = 'success'
  qData = f
  cache[curDev] = f === 1 ? 1 : 2
  watchApply()
}

export const realtimeErr = () => {
  if (autoRf === 0) return
  autoRf = 0
  qStatus = 'error'
  cache[curDev] = 3
  watchApply()
}

export const poll = () => {
  if (!visible) return

  if (autoRf === 1) autoRf = 0
  pollRf = curDev
}

export const pollOk = (f: 0 | 1) => {
  if (pollRf === 0) return
  const key = pollRf
  pollRf = 0
  cache[key] = f === 1 ? 1 : 2
  if (key !== curDev) return
  qStatus = 'success'
  qData = f
  watchApply()
}

export const pollErr = () => {
  if (pollRf === 0) return
  const key = pollRf
  pollRf = 0
  cache[key] = 3
  if (key !== curDev) return
  qStatus = 'error'
  watchApply()
}

export const refresh = () => {
  if (autoRf === 1) autoRf = 0
  if (pollRf === curDev) pollRf = 0
  refreshRf = curDev
}

export const refreshOk = (f: 0 | 1) => {
  if (refreshRf === 0) return
  const key = refreshRf
  refreshRf = 0
  cache[key] = f === 1 ? 1 : 2
  if (key !== curDev) {
    return
  }
  qStatus = 'success'
  qData = f
  if (f === 1) lastFix = 1
  watchApply()
}

export const refreshErr = () => {
  if (refreshRf === 0) return
  const key = refreshRf
  refreshRf = 0
  if (key !== curDev) {
    cache[key] = 3
    return
  }
  qStatus = 'error'
  cache[curDev] = 3
  if (qData === 1) lastFix = 1
  if (qStatus !== 'error') fallbackWhileFine = true
  fbRefresh = curDev
  watchApply()
}

export const fallbackOk = (p: 0 | 1) => {
  if (fbWatch === 0) return
  const dev = fbWatch
  fbWatch = 0
  if (dev !== curDev) return
  fallbackFix = p
  watchApply()
}

export const fallbackErr = () => {
  if (fbWatch === 0) return
  fbWatch = 0
}

export const refreshFallbackOk = (p: 0 | 1) => {
  if (fbRefresh === 0) return
  const dev = fbRefresh
  fbRefresh = 0
  if (dev !== curDev) return
  fallbackFix = p
  if (p === 1) lastFix = 1
  watchApply()
}

export const refreshFallbackErr = () => {
  if (fbRefresh === 0) return
  fbRefresh = 0
}

export const hide = () => {
  if (!visible) return
  visible = false
}

export const show = () => {
  if (visible) return
  visible = true
  if (autoRf === 1) autoRf = 0
  if (pollRf === curDev) pollRf = 0
  pollRf = curDev
}

export const noCrossDeviceLastFix = () => lastFix !== 2

export const noFallbackWhileFine = () => !fallbackWhileFine
