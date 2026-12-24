let cred: 'none' | 't1' | 't2' = 'none'

let slotA: 'free' | 'capturing' | 't1' | 't2' | 'other' = 'free'
let slotB: 'free' | 'capturing' | 't1' | 't2' | 'other' = 'free'

let lastClearHad: 'none' | 't1' | 't2' = 'none'
let lastClearUsed: 'none' | 't1' | 't2' | 'other' = 'none'

let last31Used: 'none' | 't1' | 't2' | 'other' = 'none'
let last31Had: 'none' | 't1' | 't2' = 'none'
let last31PostCred: 'none' | 't1' | 't2' = 'none'
let last31Cleared = false

export const beginRequest = (which: 'A' | 'B') => {
  if (which === 'A') {
    if (slotA !== 'free') return
    slotA = cred === 'none' ? 'capturing' : cred
    return
  }
  if (slotB !== 'free') return
  slotB = cred === 'none' ? 'capturing' : cred
}

export const tokenCaptured = (which: 'A' | 'B', token: 't1' | 't2' | 'other') => {
  if (which === 'A') {
    if (slotA !== 'capturing') return
    if (token === 'other' && cred !== 'none') return
    if (token !== 'other' && token !== cred) return
    slotA = token
    return
  }
  if (slotB !== 'capturing') return
  if (token === 'other' && cred !== 'none') return
  if (token !== 'other' && token !== cred) return
  slotB = token
}

export const switchTo = (t: 't1' | 't2') => {
  cred = t
}

export const respond = (which: 'A' | 'B', code: 'ok' | 'err31' | 'err5') => {
  const slot = which === 'A' ? slotA : slotB
  if (slot === 'free' || slot === 'capturing') return
  if (code === 'err31') {
    last31Used = slot
    last31Had = cred
    last31Cleared = slot === cred
    if (slot === cred) {
      lastClearHad = cred
      lastClearUsed = slot
      cred = 'none'
    }
    last31PostCred = cred
  }
  if (which === 'A') slotA = 'free'
  else slotB = 'free'
}

export const Stale31SparesNewerSession = () =>
  lastClearUsed === 'none' || lastClearHad === lastClearUsed

export const Respond31MatchesToken = () =>
  last31Used === 'none' ||
  (last31Cleared === (last31Had !== 'none' && last31Used === last31Had) &&
    last31PostCred === (last31Cleared ? 'none' : last31Had))

export const ClearClearedSomething = () => lastClearUsed === 'none' || lastClearHad !== 'none'
