type Who = 'none' | 'u1' | 'u3' | 'ca1'
type Key = 'u1' | 'u3' | 'ca1'
type Acct = 'a1'
type Src = 'credentials' | 'bridge'
type Tok = 0 | 1 | 2 | 3 | 4

let session = { tok: 0 as Tok, who: 'none' as Who, src: 'credentials' as Src }

let qCap = { tok: 0 as Tok, who: 'none' as Who, src: 'credentials' as Src }
let qState: 'idle' | 'ok' | 'err' = 'idle'
let qUid: 1 | 3 = 3

type SessionTokens = { u1: Tok; u3: Tok; ca1: Tok }
let sessOfKey: SessionTokens = { u1: 0, u3: 0, ca1: 0 }
let sessSrcU1: Src = 'credentials'

let hasCredA1 = false

let bridgeAccountKey: '' | 'u1' | 'u3' = ''

let nextTok: 0 | 1 | 2 | 3 | 4 = 0

type Slot = { active: boolean; tok: Tok; doneOk: boolean; seq: 0 | 1 | 2 | 3 | 4 | 5 }
let slotA: Slot = { active: false, tok: 0, doneOk: false, seq: 0 }
let slotB: Slot = { active: false, tok: 0, doneOk: false, seq: 0 }

let selectionSeq: 0 | 1 | 2 | 3 | 4 | 5 = 0

let lastSelTok: Tok = 0
let expiredAfter = false

let badStaleExpiry = false
let badLateWinner = false
let badStaleProfile = false

const NONE = { tok: 0 as Tok, who: 'none' as Who, src: 'credentials' as Src }

const keyOfWho = (w: Who): '' | Key => (w === 'none' ? '' : w)
const uidOfWho = (w: Who): 0 | 1 | 3 => (w === 'u1' ? 1 : w === 'u3' ? 3 : 0)
const tokOfKey = (k: '' | Key): Tok =>
  k === '' ? 0 : k === 'u1' ? sessOfKey.u1 : k === 'u3' ? sessOfKey.u3 : sessOfKey.ca1
const setKeyTok = (k: Key, t: Tok) => {
  if (k === 'u1') sessOfKey.u1 = t
  else if (k === 'u3') sessOfKey.u3 = t
  else sessOfKey.ca1 = t
}
const srcOfKey = (k: Key): Src => (k === 'u1' ? sessSrcU1 : k === 'u3' ? 'bridge' : 'credentials')
const setKeySrc = (k: Key, s: Src) => {
  if (k === 'u1') sessSrcU1 = s
}
const clearQueries = () => {
  qState = 'idle'
  qCap = NONE
}

const beginSlot = (): boolean => {
  if (nextTok >= 4) return false
  if (selectionSeq >= 5) return false
  if (!slotA.active) {
    selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5
    slotA = { active: true, tok: (nextTok + 1) as Tok, doneOk: false, seq: selectionSeq }
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4
    return true
  }
  if (!slotB.active) {
    selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5
    slotB = { active: true, tok: (nextTok + 1) as Tok, doneOk: false, seq: selectionSeq }
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4
    return true
  }
  return false
}

export const beginLogin = (_acct: Acct) => {
  beginSlot()
}

export const resolveLogin = (slot: 0 | 1, outcome: 'okKnown' | 'okUnknown' | 'fail') => {
  const s = slot === 0 ? slotA : slotB
  const o = slot === 0 ? slotB : slotA
  if (!s.active) return
  if (outcome === 'fail') {
    if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: false, seq: slotA.seq }
    else slotB = { active: false, tok: slotB.tok, doneOk: false, seq: slotB.seq }
    return
  }
  if (s.seq !== selectionSeq) {
    if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: false, seq: slotA.seq }
    else slotB = { active: false, tok: slotB.tok, doneOk: false, seq: slotB.seq }
    return
  }

  const who: Who = outcome === 'okKnown' ? 'u1' : 'ca1'
  session = { tok: s.tok, who, src: 'credentials' }
  setKeyTok(who, s.tok)
  setKeySrc(who, 'credentials')
  hasCredA1 = true
  if (slot === 0) slotA = { active: false, tok: slotA.tok, doneOk: true, seq: slotA.seq }
  else slotB = { active: false, tok: slotB.tok, doneOk: true, seq: slotB.seq }
  clearQueries()
  lastSelTok = s.tok
  expiredAfter = false

  if (!o.active && o.doneOk && s.tok < o.tok) badLateWinner = true
}

export const selectAccountCached = (key: Key) => {
  if (hasCredA1 && key !== 'u3') return

  if (tokOfKey(key) === 0) return

  if (keyOfWho(session.who) === key) return
  if (selectionSeq >= 5) return
  selectionSeq = (selectionSeq + 1) as 0 | 1 | 2 | 3 | 4 | 5
  session = { tok: tokOfKey(key), who: key, src: srcOfKey(key) }
  clearQueries()
  lastSelTok = session.tok
  expiredAfter = false
}

export const selectAccountCred = (_acct: Acct) => {
  if (!hasCredA1) return
  beginSlot()
}

export const beginProfileQuery = () => {
  qCap = session
  qState = 'idle'
}

export const resolveProfileQuery = (outcome: 'ok1' | 'ok3' | 'err') => {
  if (qState !== 'idle') return
  const pUid: 1 | 3 = outcome === 'ok1' ? 1 : 3
  const selUid = uidOfWho(qCap.who)
  if (outcome !== 'err' && selUid !== 0 && selUid !== pUid) {
    qState = 'err'
    return
  }

  if (outcome !== 'err') {
    if (qCap.who === 'ca1' && pUid !== 1) return
    if (qCap.who === 'none' && pUid !== 3) return
  }
  qState = outcome === 'err' ? 'err' : 'ok'
  if (outcome !== 'err') qUid = pUid
}

export const applyProfile = () => {
  if (qState !== 'ok') return

  if (qCap.tok !== session.tok || qCap.who !== session.who || qCap.src !== session.src) return
  const pUid = qUid
  const key: Key = pUid === 1 ? 'u1' : 'u3'
  const needsFill = qCap.who === 'ca1'
  if (nextTok + (needsFill ? 2 : 1) > 4) return
  const loginTok = (nextTok + 1) as Tok
  nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4
  setKeyTok(key, loginTok)
  setKeySrc(key, qCap.src)
  if (qCap.src === 'bridge') bridgeAccountKey = key
  if (needsFill) {
    session = { tok: (nextTok + 1) as Tok, who: 'u1', src: qCap.src }
    nextTok = (nextTok + 1) as 0 | 1 | 2 | 3 | 4
    lastSelTok = session.tok
    expiredAfter = false
  }

  if (session.who !== 'none' && keyOfWho(session.who) !== key) badStaleProfile = true
  qState = 'idle'
}

export const expireSession = (kind: 'current' | 'stale') => {
  if (kind === 'stale') return
  if (session.who === 'none') return
  session = NONE
  expiredAfter = true
}

export const registryConsistent = () =>
  session.who === 'none' || tokOfKey(keyOfWho(session.who)) !== 0

export const bridgeFallbackConsistent = () =>
  bridgeAccountKey === '' || tokOfKey(bridgeAccountKey) !== 0

export const sessionMatchesLastSelection = () => expiredAfter || session.tok === lastSelTok

export const noStaleProfileApply = () => !badStaleProfile

export const noStaleInvalidation = () => !badStaleExpiry

export const noLateWinner = () => !badLateWinner
