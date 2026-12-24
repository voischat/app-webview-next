let request = 0
let address: '' | 'a' | 'b' = ''
let pending = false
let c1: '' | 'a' | 'b' = ''
let c2: '' | 'a' | 'b' = ''
let f1: null | 'p1' | 'p2' = null
let f2: null | 'p1' | 'p2' = null
let f3: null | 'p1' | 'p2' = null
let writtenBy: number = 0

/** @constraint */
export const bounded = () => request <= 2

const flightAt = (c: number) => (c === 1 ? f1 : c === 2 ? f2 : f3)

export const beginLoad = (point: 'p1' | 'p2') => {
  request += 1
  if (point === 'p1' ? c1 !== '' : c2 !== '') {
    address = point === 'p1' ? c1 : c2
    pending = false
    writtenBy = request
    return
  }
  address = ''
  pending = true
  if (request === 1) f1 = point
  else if (request === 2) f2 = point
  else f3 = point
}

export const resolveLoad = (c: 1 | 2 | 3, ok: boolean, text: 'a' | 'b') => {
  const f = flightAt(c)
  if (f === null) return
  if (c === 1) f1 = null
  else if (c === 2) f2 = null
  else f3 = null
  if (!ok) {
    if (c !== request) return
    address = ''
    pending = false
    writtenBy = c
    return
  }
  if (f === 'p1') c1 = text
  else c2 = text
  if (c !== request) return
  address = text
  pending = false
  writtenBy = c
}

export const clear = () => {
  request += 1
  address = ''
  pending = false
  writtenBy = 0
}

export const clearCache = () => {
  c1 = ''
  c2 = ''
}

export const addressMatchesLatest = () => address === '' || writtenBy === request

export const pendingMatchesFlight = () =>
  pending === ((request === 1 ? f1 : request === 2 ? f2 : f3) !== null)

export const pendingImpliesEmptyAddress = () => !pending || address === ''
