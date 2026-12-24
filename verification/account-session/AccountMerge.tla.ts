import { mergeAccount } from '../../apps/website/src/auth/accounts.ts'
import type { SavedAccount } from '../../apps/website/src/auth/types.ts'

type Key = '' | 'user:1' | 'credentials:a1'
type Entry = { uid: 0 | 1; acct: 0 | 1; bridge: boolean; key: Key }

let list: Entry[] = []

let lastKey: Key = ''
let hasIncoming = false

let badWipe = false
let badFlagLoss = false

const toSaved = (e: Entry): SavedAccount => ({
  key: e.key === '' ? 'credentials:' : e.key,
  userId: e.uid === 0 ? undefined : e.uid,
  account: e.acct === 0 ? undefined : 'a1',
  num: '',
  nick: '',
  avatar: '',
  bridge: e.bridge,
})

const incomingEntry = (inc: { uid: 0 | 1; acct: 0 | 1; bridge: boolean }): Entry => ({
  ...inc,
  key: inc.uid === 1 ? 'user:1' : inc.acct === 1 ? 'credentials:a1' : '',
})

export const remember = (inc: { uid: 0 | 1; acct: 0 | 1; bridge: boolean }) => {
  if (inc.uid === 0 && inc.acct === 0) return
  if (inc.uid === 1 && inc.acct === 0 && !inc.bridge) {
    return
  }
  const entry = incomingEntry(inc)
  const matches = list.filter(
    (saved) => saved.key === entry.key || (inc.acct !== 0 && saved.acct === inc.acct),
  )
  const knownBefore = inc.uid === 0 && matches.some((m) => m.uid === 1)
  const mergedFlagLoss = matches.some((m) => m.bridge) === true && inc.bridge === false
  list = mergeAccount(list.map(toSaved), toSaved(entry)).map((s) => ({
    uid: s.userId === undefined ? 0 : 1,
    acct: s.account === undefined ? 0 : 1,
    bridge: s.bridge,
    key: s.key === 'user:1' || s.key === 'credentials:a1' ? s.key : '',
  }))

  if (knownBefore && list[0]?.uid !== 1) badWipe = true
  if (mergedFlagLoss && list[0]?.bridge !== true) badFlagLoss = true
  lastKey = entry.key
  hasIncoming = true
}

/** @always */
export const mergedFirst = (_before: { list: Entry[]; hasIncoming: boolean }) =>
  !hasIncoming || (list.length > 0 && list[0].key === lastKey)

export const keysUnique = () => {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].key !== '' && list[i].key === list[j].key) return false
    }
  }
  return true
}

export const acctsUnique = () => {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].acct !== 0 && list[i].acct === list[j].acct) return false
    }
  }
  return true
}

export const knownUserIdStaysKnown = () => !badWipe

export const bridgeFlagSurvives = () => !badFlagLoss
