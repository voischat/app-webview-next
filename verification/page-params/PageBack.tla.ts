type Entry = { owned: boolean; back: boolean }

let hist: Entry[] = [{ owned: false, back: false }]
let pos = 0
let sessionStart = 0
let stored: number | undefined = undefined
let url: 'a' | 'b' = 'a'
let storedUrl: 'none' | 'a' | 'b' = 'none'
let trueStart = 0
let lastReloadOk = true
let closePageCalls = 0

const depthAt = (i: number) =>
  hist[i] !== undefined && hist[i].owned && hist[i].back ? Math.max(0, i - sessionStart) : 0

const trueDepthAt = (i: number) =>
  hist[i] !== undefined && hist[i].owned && hist[i].back ? Math.max(0, i - trueStart) : 0

export const boot = () => {
  const entry = hist[pos]
  if (entry !== undefined && entry.owned) return
  hist = hist.map((entry, i) => (i === pos ? { owned: true, back: false } : entry))
  const reusable = stored !== undefined && (storedUrl === 'none' || storedUrl === url)
  sessionStart = reusable ? stored : pos
  stored = sessionStart
  storedUrl = url
  trueStart = pos
}

export const reload = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  const reusable = stored !== undefined && (storedUrl === 'none' || storedUrl === url)
  sessionStart = reusable ? stored : pos
  stored = sessionStart
  storedUrl = url
  lastReloadOk = sessionStart === trueStart
}

export const hostReusesTab = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  hist = [...hist, { owned: false, back: false }]
  pos = hist.length - 1
  url = url === 'a' ? 'b' : 'a'
}

export const routerPush = () => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  hist = [...hist, { owned: true, back: true }]
  pos = hist.length - 1
  url = url === 'a' ? 'b' : 'a'
  storedUrl = url
}

export const goBack = (count: 1 | 2) => {
  const entry = hist[pos]
  if (entry === undefined || !entry.owned) return
  const depth = depthAt(pos)
  if (depth === 0) {
    closePageCalls += 1
    return
  }
  pos = pos - Math.min(count, depth)
}

export const screenStaysInOwnSession = () => pos >= trueStart

export const reloadsKeepSession = () => lastReloadOk

/** @always */
export const closeOnlyWhenDepthSpent = (before: {
  closePageCalls: number
  hist: Entry[]
  pos: number
  sessionStart: number
}) => {
  if (closePageCalls !== before.closePageCalls + 1) return true
  const entry = before.hist[before.pos]
  const depth =
    entry !== undefined && entry.owned && entry.back
      ? Math.max(0, before.pos - before.sessionStart)
      : 0
  return depth === 0
}

/** @always */
export const goBackNeverOverPops = (before: {
  hist: Entry[]
  pos: number
  sessionStart: number
}) => {
  const entry = before.hist[before.pos]
  const depth =
    entry !== undefined && entry.owned && entry.back
      ? Math.max(0, before.pos - before.sessionStart)
      : 0
  return pos >= before.pos - Math.min(2, depth)
}

/** @constraint */
export const bounded = () =>
  hist.length <= 3 && closePageCalls <= 3 && trueStart <= 2 && sessionStart <= 2
