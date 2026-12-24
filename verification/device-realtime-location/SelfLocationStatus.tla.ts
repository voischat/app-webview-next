let status: 'idle' | 'starting' | 'tracking' | 'denied' | 'error' = 'idle'
let point: 0 | 1 = 0
let visible: boolean = true

export const hide = () => {
  if (!visible) return
  visible = false
  if (status === 'starting' || status === 'tracking') status = 'idle'
}

export const show = () => {
  if (visible) return
  visible = true
  if (status === 'starting' || status === 'tracking' || status === 'denied') return
  status = 'starting'
}

export const startOk = () => {
  if (status !== 'starting') return
  status = 'tracking'
}

export const startDenied = () => {
  if (status !== 'starting') return
  status = 'denied'
}

export const startFail = () => {
  if (status !== 'starting') return
  status = 'error'
}

export const pollFix = () => {
  if (status !== 'tracking') return
  point = 1
}

export const pollDenied = () => {
  if (status !== 'tracking') return
  status = 'denied'
}

export const pollFail = () => {
  if (status !== 'tracking') return
  status = 'error'
}

const canRetry = () =>
  status !== 'starting' && (point === 0 || status === 'denied' || status === 'error')

export const restart = () => {
  if (!canRetry()) return
  status = 'starting'
}

export const failureStatesOfferRetry = () =>
  (status !== 'denied' && status !== 'error') || canRetry()
