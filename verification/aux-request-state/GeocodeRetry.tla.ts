let attempt: number = 1
let settled: 'pending' | 'resolved' | 'rejected' = 'pending'
let waitedMs: 0 | 800 | 2400 | 5600 | 12000 = 0

export const attemptSucceeds = () => {
  if (settled !== 'pending') return
  if (attempt > 5) return
  settled = 'resolved'
}

export const attemptFails = () => {
  if (settled !== 'pending') return
  if (attempt > 5) return
  if (attempt === 1) waitedMs = 800
  else if (attempt === 2) waitedMs = 2400
  else if (attempt === 3) waitedMs = 5600
  else if (attempt === 4) waitedMs = 12000
  else {
    settled = 'rejected'
    return
  }
  attempt += 1
}

export const rejectsAfterFullBackoff = () => settled !== 'rejected' || waitedMs === 12000

export const resolvesBeforeExhaustion = () => settled !== 'resolved' || attempt <= 5

export const chainBounded = () => attempt <= 5
