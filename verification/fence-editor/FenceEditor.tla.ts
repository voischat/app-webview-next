type Point = 0 | 1
type Radius = 200 | 300 | 400
type Name = '' | 'a'
type QueryStatus = 'loading' | 'success' | 'error'

let hasFence: boolean
let storedCenter: Point = 0
let storedRadius: Radius = 300
let storedName: Name = 'a'

let queryStatus: QueryStatus = 'loading'

let seeded = false

let center: Point | null = null
let pending: Point | null = null
let picked = false
let editing = false
let radius: Radius = 300
let name: Name = ''
let nameError = false
let submitError = false

let saveInflight = false
let savePayload: { center: Point; radius: Radius; name: Name } | null = null
let saveStarted = 0
let saveSettled = 0

let removeInflight = false
let dialogOpen = false
let removeError = false
let removeStarted = 0
let removeSettled = 0

let realtimeStatus: QueryStatus = 'loading'
let fallbackFix: Point | null = null
let lastFix: Point | null = null

function updateLastFix(): void {
  const fix = realtimeStatus === 'error' ? fallbackFix : null
  if (fix !== null) lastFix = fix
}

function runSeedWatch(): void {
  if (seeded) return
  if (queryStatus !== 'success') return
  if (hasFence) {
    seeded = true

    center = storedCenter
    radius = storedRadius
    name = storedName
    return
  }
  const fix = lastFix
  if (fix !== null) {
    seeded = true

    if (pending === null && !picked) center = fix
    return
  }
}

function clampRadius(next: number): Radius {
  return Math.min(400, Math.max(200, next)) as Radius
}

function canInteract(): boolean {
  return queryStatus === 'success'
}

function codeDirty(): boolean {
  if (!hasFence) return center !== null || pending !== null
  return (
    pending !== null ||
    center === null ||
    center !== storedCenter ||
    radius !== storedRadius ||
    name !== storedName
  )
}

export const fenceQueryResolves = (ok: boolean) => {
  if (queryStatus === 'success') return
  if (!ok) {
    queryStatus = 'error'
    return
  }
  queryStatus = 'success'

  editing = !hasFence
  runSeedWatch()
}

export const realtimeResolves = () => {
  if (realtimeStatus !== 'loading') return
  realtimeStatus = 'success'
  lastFix = 0
  runSeedWatch()
}

export const realtimeFails = () => {
  if (realtimeStatus !== 'loading') return
  realtimeStatus = 'error'
  updateLastFix()
  runSeedWatch()
}

export const fallbackArrives = () => {
  if (realtimeStatus !== 'error') return
  if (fallbackFix !== null) return
  fallbackFix = 0
  updateLastFix()
  runSeedWatch()
}

export const pickCenter = (point: 1) => {
  if (!canInteract()) return
  pending = point
  editing = true
}

export const editFence = () => {
  if (!canInteract()) return
  editing = true
}

export const setName = (value: Name) => {
  if (!canInteract()) return
  name = value
  nameError = value === ''
}

export const stepRadius = (delta: 100 | -100) => {
  if (!canInteract()) return
  radius = clampRadius(radius + delta)
}

export const cancelEdit = () => {
  if (!canInteract()) return
  if (saveInflight || removeInflight) return
  pending = null
  if (hasFence) {
    center = storedCenter
    editing = false
    radius = storedRadius
    name = storedName
    nameError = false
    submitError = false
  }
}

export const save = () => {
  if (!canInteract()) return
  if (saveInflight || removeInflight) return

  if (!codeDirty()) return
  if (pending !== null) {
    center = pending
    pending = null
    picked = true
  }
  if (center === null) {
    submitError = true
    return
  }
  submitError = false
  if (name === '') {
    nameError = true
    return
  }
  saveInflight = true
  saveStarted = saveStarted + 1
  savePayload = { center, radius, name }
}

export const resolveSave = (ok: boolean) => {
  if (!saveInflight) return
  const payload = savePayload
  saveInflight = false
  saveSettled = saveSettled + 1
  savePayload = null
  if (!ok) {
    submitError = true
    return
  }
  if (payload === null) return
  hasFence = true
  storedCenter = payload.center
  storedRadius = payload.radius
  storedName = payload.name
  nameError = false
  submitError = false
  editing = false
}

export const askRemoveFence = () => {
  if (!canInteract()) return
  if (!editing) return
  removeError = false
  dialogOpen = true
}

export const dismissDialog = () => {
  if (removeInflight) return
  dialogOpen = false
}

export const removeFence = () => {
  if (!canInteract()) return
  if (!dialogOpen) return
  if (!hasFence) return
  if (removeInflight || saveInflight) return
  removeInflight = true
  removeStarted = removeStarted + 1
}

export const resolveRemove = (ok: boolean) => {
  if (!removeInflight) return
  removeInflight = false
  removeSettled = removeSettled + 1
  if (ok) {
    dialogOpen = false
    hasFence = false
  } else {
    removeError = true
  }
}

export const typeOk = () =>
  (hasFence === true || hasFence === false) &&
  (storedCenter === 0 || storedCenter === 1) &&
  (storedRadius === 200 || storedRadius === 300 || storedRadius === 400) &&
  (storedName === '' || storedName === 'a' || storedName === 'b') &&
  (queryStatus === 'loading' || queryStatus === 'success' || queryStatus === 'error') &&
  (center === null || center === 0 || center === 1) &&
  (pending === null || pending === 0 || pending === 1) &&
  (picked === true || picked === false) &&
  (editing === true || editing === false) &&
  (radius === 200 || radius === 300 || radius === 400) &&
  (name === '' || name === 'a' || name === 'b') &&
  (nameError === true || nameError === false) &&
  (submitError === true || submitError === false) &&
  (saveInflight === true || saveInflight === false) &&
  (removeInflight === true || removeInflight === false) &&
  (dialogOpen === true || dialogOpen === false) &&
  (removeError === true || removeError === false) &&
  (realtimeStatus === 'loading' || realtimeStatus === 'success' || realtimeStatus === 'error') &&
  (fallbackFix === null || fallbackFix === 0 || fallbackFix === 1) &&
  (lastFix === null || lastFix === 0 || lastFix === 1) &&
  saveStarted >= 0 &&
  saveSettled >= 0 &&
  saveSettled <= saveStarted &&
  removeStarted >= 0 &&
  removeSettled >= 0 &&
  removeSettled <= removeStarted

export const noDoubleSave = () => saveStarted <= saveSettled + 1
export const noDoubleRemove = () => removeStarted <= removeSettled + 1

export const inflightMeansPayload = () => saveInflight === (savePayload !== null)
export const payloadCenterIsCommittedCenter = () =>
  savePayload === null || (savePayload as { center: Point }).center === center

export const dirtyIsFalseOnlyWhenFormMatchesStored = () => {
  const specDirty =
    pending !== null ||
    (hasFence
      ? center !== storedCenter || radius !== storedRadius || name !== storedName
      : center !== null)
  return !specDirty || codeDirty()
}

const cancelRestoresStoredFields = (before: {
  pending: Point | null
  center: Point | null
  picked: boolean
  hasFence: boolean
  saveInflight: boolean
  saveStarted: number
}) =>
  !(
    before.pending !== null &&
    pending === null &&
    center === before.center &&
    picked === before.picked &&
    before.hasFence &&
    saveInflight === before.saveInflight &&
    saveStarted === before.saveStarted &&
    nameError === false
  ) ||
  (editing === false &&
    center === storedCenter &&
    radius === storedRadius &&
    name === storedName &&
    nameError === false &&
    submitError === false)

const failedSaveKeepsEditing = (before: { saveInflight: boolean; editing: boolean }) =>
  !(before.saveInflight && saveInflight === false && submitError === true) ||
  editing === before.editing

const failedRemoveKeepsDialog = (before: { removeInflight: boolean }) =>
  !(before.removeInflight && removeInflight === false && removeError === true) ||
  dialogOpen === true

const successfulSaveEchoesStored = (before: {
  saveInflight: boolean
  saveSettled: number
  savePayload: { center: Point; radius: Radius; name: Name } | null
  center: Point | null
}) => {
  if (!(
    before.saveInflight &&
    saveInflight === false &&
    submitError === false &&
    saveSettled === before.saveSettled + 1
  ))
    return true
  const payload = before.savePayload
  if (payload === null) return false
  return (
    editing === false &&
    hasFence === true &&
    center === before.center &&
    storedCenter === payload.center &&
    storedRadius === payload.radius &&
    storedName === payload.name
  )
}

const fixCannotStealCommittedCenter = (before: {
  lastFix: Point | null
  picked: boolean
  pending: Point | null
  center: Point | null
}) =>
  lastFix === before.lastFix ||
  !(before.picked || before.pending !== null) ||
  center === before.center

const availableFixSeedsCenter = (before: {
  lastFix: Point | null
  hasFence: boolean
  queryStatus: QueryStatus
  picked: boolean
  pending: Point | null
  center: Point | null
}) =>
  lastFix === before.lastFix ||
  before.hasFence ||
  before.queryStatus !== 'success' ||
  before.picked ||
  before.pending !== null ||
  before.center !== null ||
  center === lastFix

type BeforeState = {
  pending: Point | null
  center: Point | null
  picked: boolean
  hasFence: boolean
  saveInflight: boolean
  saveStarted: number
  editing: boolean
  removeInflight: boolean
  saveSettled: number
  savePayload: { center: Point; radius: Radius; name: Name } | null
  lastFix: Point | null
  queryStatus: QueryStatus
}

/** @always */
export const fenceStepProperties = (before: BeforeState) =>
  cancelRestoresStoredFields(before) &&
  failedSaveKeepsEditing(before) &&
  failedRemoveKeepsDialog(before) &&
  successfulSaveEchoesStored(before) &&
  fixCannotStealCommittedCenter(before) &&
  availableFixSeedsCenter(before)

/** @constraint */
export const bounded = () => saveStarted < 2 && removeStarted < 2
