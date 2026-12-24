// TLA-ts model of apps/website/src/composables/useFenceEditor.ts at commit 2e8bdfa
// plus the fixes this model found: dirty compares the committed centre, Cancel
// restores it, the seeding watch no longer consumes the one-shot seed on a
// realtime error, and save/remove cross-guard each other.
//
// The composable is Vue-reactive (computed/watch/useQuery/useMutation), so the model
// mirrors its state machine by hand instead of importing it (same approach as the
// repo's RenewPayment precedent). Every action below maps to concrete lines, cited
// inline. Async requests are split into begin/resolve pairs so other actions can run
// between the request and its outcome - the real interleaving a network round trip
// allows. Vue watch callbacks are folded into the actions that change their sources
// (a watch runs synchronously in the same flush as the change that triggers it).
//
// Save entry is modeled as ONE atomic step through validation to mutateAsync. In the
// real code the only awaits between the isLoading guard (useFenceEditor.ts:250) and
// mutateAsync (:263) are microtask hops (safeParseAsync on a sync valibot schema,
// colada's onMutate), and a real user click is a macrotask that cannot run between
// microtasks of one task - so no user action can interleave in that window. The
// validating window is documented in the README, not modeled as interleavable.

type Point = 0 | 1
type Radius = 200 | 300 | 400
type Name = "" | "a"
type QueryStatus = "loading" | "success" | "error"

// ---- state ----------------------------------------------------------------

// The stored fence. One device per run; the server snapshot the query returns.
// hasFence has no initial value, so the run starts from both configurations
// (device with and without a stored fence). storedCenter is fixed at 0 and
// storedName at "a": the properties only ever compare local state against the
// stored values, so a second representative adds no coverage.
let hasFence: boolean
let storedCenter: Point = 0
let storedRadius: Radius = 300
let storedName: Name = "a"

// fence query (useQuery at :25-31). status never leaves "success" on a refetch
// (colada keeps the settled status), so the editing watch (:103-110) fires only on
// loading/error -> success transitions.
let queryStatus: QueryStatus = "loading"

// one-shot seeding guard (seededDeviceId, :66/:86/:89/:94/:98)
let seeded = false

// editor state (shallowRefs :39-46 plus the form field :58-61)
let center: Point | null = null
let pending: Point | null = null
let picked = false
let editing = false
let radius: Radius = 300
let name: Name = ""
let nameError = false // errors.name (useFormValidation)
let submitError = false // submitError (useFormValidation)

// save mutation (:235-276). isLoading is entry.asyncStatus === "loading" in colada;
// it is set synchronously inside mutateAsync.
let saveInflight = false
let savePayload: { center: Point; radius: Radius; name: Name } | null = null
let saveStarted = 0 // mutateAsync calls that started
let saveSettled = 0 // save outcomes that landed

// remove mutation (:242-294) and the page's delete dialog (DeviceMapPage.vue:649-662)
let removeInflight = false
let dialogOpen = false
let removeError = false
let removeStarted = 0
let removeSettled = 0

// realtime location query (:35-37 useDeviceRealtimeLocation, poll: false)
let realtimeStatus: QueryStatus = "loading"
let fallbackFix: Point | null = null // getRecentTrackPoint fallback (:21, :41)
let lastFix: Point | null = null // deviceRealtime.lastFix (:24)

// ---- helpers (not exported, run only through actions) ----------------------

// lastFix watch of useDeviceRealtimeLocation (:27-48), single-device branch. The
// realtime fix itself is not kept as state: within one modeled episode it is read
// only in the step that sets it (success sets lastFix directly; within an error
// episode data is undefined, so the watch reads the fallback).
function updateLastFix(): void {
  const fix = realtimeStatus === "error" ? fallbackFix : null
  if (fix !== null) lastFix = fix
}

// seeding watch (:83-101). Sources: fence data (queryStatus success), the realtime
// status, and the mapped fix (lastFix). Runs synchronously after each source change.
function runSeedWatch(): void {
  if (seeded) return // seededDeviceId === deviceId (:86)
  if (queryStatus !== "success") return // data === undefined (:87)
  if (hasFence) {
    seeded = true // :89
    // seedFence (:68-74): center/radius/name from the stored fence
    center = storedCenter
    radius = storedRadius
    name = storedName
    return
  }
  const fix = lastFix
  if (fix !== null) {
    seeded = true // :94
    // seedFix (:76-81): skipped while a pick is pending or was saved
    if (pending === null && !picked) center = fix
    return
  }
  // fixed: the realtime-error branch no longer marks seeded without seeding;
  // a fallback fix arriving later reaches the fix branch above
}

function clampRadius(next: number): Radius {
  return Math.min(400, Math.max(200, next)) as Radius
}

function canInteract(): boolean {
  return queryStatus === "success" // QueryState overlay blocks the map until success
}

// dirty computed (:120-128), exactly as the code computes it (no whitespace in the
// Name domain, so trim is the identity).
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

// ---- environment: fence query and realtime fix ------------------------------

// The fence query resolves (:25-31, colada fetch). ok=false models a network error:
// colada keeps data undefined on error, so seeding stays blocked until a retry.
export const fenceQueryResolves = (ok: boolean) => {
  if (queryStatus === "success") return // refetches keep status success; no watch fires
  if (!ok) {
    queryStatus = "error"
    return
  }
  queryStatus = "success"
  // status watch (:103-110): editing = fence == null
  editing = !hasFence
  runSeedWatch() // data became defined
}

// The realtime query resolves with a fix. One representative value is enough:
// every checked property compares a fix against "no fix" or through
// center === lastFix, never through the fix's identity. A null report (device
// offline) leaves lastFix untouched, exactly like a fix the seeding ignores, so it
// is outside the model's value domain.
export const realtimeResolves = () => {
  if (realtimeStatus !== "loading") return // poll: false, one fetch, no UI retry
  realtimeStatus = "success"
  lastFix = 0 // lastFix watch: fix = realtimeFix (fresh data)
  runSeedWatch()
}

// The realtime query fails. useDeviceRealtimeLocation (:39-46) then starts the
// getRecentTrackPoint fallback.
export const realtimeFails = () => {
  if (realtimeStatus !== "loading") return
  realtimeStatus = "error"
  updateLastFix()
  runSeedWatch()
}

// The fallback track point arrives (:41-44), same representative-value argument as
// realtimeResolves. Only fetched while the realtime query has errored, and only
// once per error episode.
export const fallbackArrives = () => {
  if (realtimeStatus !== "error") return
  if (fallbackFix !== null) return
  fallbackFix = 0
  updateLastFix()
  runSeedWatch()
}

// ---- user actions -----------------------------------------------------------

// pickCenter (:207-212), map long press. Runs during an in-flight save too - the
// map is not blocked while the save request is on the wire. One picked point (the
// one different from the stored center) is representative: a long press on the
// current center reaches the same states through picked/pending without any
// property depending on the point's identity.
export const pickCenter = (point: 1) => {
  if (!canInteract()) return
  pending = point
  editing = true
  // fitNonce++ and showAddress are rendering/address side effects, not state here
}

// editFence (:214-216), the Edit button in FenceTabContent.vue.
export const editFence = () => {
  if (!canInteract()) return
  editing = true
}

// name input (:63-70 of FenceTabContent.vue, validateField on @input).
export const setName = (value: Name) => {
  if (!canInteract()) return
  name = value
  nameError = value === "" // validateField('name') with the required-only schema
}

// stepRadius (:231-233), the +/- buttons; the range input moves by RADIUS_STEP.
// The model steps by 100 instead of the UI's 50 and uses a 3-value radius domain:
// no property compares against a specific radius, and both clamp boundaries (the
// step at MIN_RADIUS and at the model's maximum) are still exercised.
export const stepRadius = (delta: 100 | -100) => {
  if (!canInteract()) return
  radius = clampRadius(radius + delta)
}

// cancelEdit (:218-229), the Cancel button (shown when a fence exists or a pick is
// pending). Restores centre/radius/name/errors from the stored fence.
export const cancelEdit = () => {
  if (!canInteract()) return
  if (saveInflight || removeInflight) return // cross-guard: no cancel while a mutation is in flight
  pending = null
  if (hasFence) {
    center = storedCenter // fixed: restore the stored centre
    editing = false
    radius = storedRadius
    name = storedName
    nameError = false // resetErrors()
    submitError = false
  }
  // no stored fence: editing, radius, name and BOTH error flags are left as they are
}

// save (:249-276), atomic through mutateAsync for the reasons in the header comment.
// The validity of the name is derived from the state (the schema only requires a
// non-empty name inside this model's value domain).
export const save = () => {
  if (!canInteract()) return
  if (saveInflight || removeInflight) return // isLoading guards (:250, cross-guard)
  // The Save button is the only caller and it is disabled while !dirty
  // (FenceTabContent.vue:86/:96 :disabled="... || !editor.dirty.value").
  if (!codeDirty()) return
  if (pending !== null) {
    center = pending // pending pick is committed to the center BEFORE the request (:251-255)
    pending = null
    picked = true
  }
  if (center === null) {
    submitError = true // pick-center-required (:256-259); unreachable from the rendered UI
    return
  }
  submitError = false // validate() clears submitError first (useFormValidation.ts:31)
  if (name === "") {
    nameError = true // validate() fails (:260-261)
    return
  }
  saveInflight = true
  saveStarted = saveStarted + 1
  savePayload = { center, radius, name } // mutateAsync (:263-268)
}

// The save request settles (mutation promise). ok=true folds the invalidateQueries
// refetch into the settle: with a single user the refetch echoes what was written.
export const resolveSave = (ok: boolean) => {
  if (!saveInflight) return
  const payload = savePayload // the mutation's captured variables (colada entry.vars)
  saveInflight = false
  saveSettled = saveSettled + 1
  savePayload = null
  if (!ok) {
    submitError = true // :274
    return
  }
  if (payload === null) return // cannot happen while saveInflight (inflightMeansPayload)
  hasFence = true
  storedCenter = payload.center
  storedRadius = payload.radius
  storedName = payload.name
  nameError = false // resetErrors (:269)
  submitError = false
  editing = false // :271
}

// askRemoveFence (:278-281), the Delete fence button (FenceTabContent.vue:102-110),
// which renders only while editing.
export const askRemoveFence = () => {
  if (!canInteract()) return
  if (!editing) return
  removeError = false
  dialogOpen = true
}

// BaseModal cancel handler (DeviceMapPage.vue:657); :dismissible is false while the
// remove mutation is loading.
export const dismissDialog = () => {
  if (removeInflight) return
  dialogOpen = false
}

// removeFence (:283-294), the dialog's Confirm button. Reached only through the
// dialog, but nothing stops it from running while a save is in flight.
export const removeFence = () => {
  if (!canInteract()) return
  if (!dialogOpen) return
  if (!hasFence) return // !current (:285)
  if (removeInflight || saveInflight) return // isLoading guards (:285, cross-guard)
  removeInflight = true
  removeStarted = removeStarted + 1
}

// The remove request settles. ok=true folds the refetch (fence gone) into the settle.
export const resolveRemove = (ok: boolean) => {
  if (!removeInflight) return
  removeInflight = false
  removeSettled = removeSettled + 1
  if (ok) {
    dialogOpen = false // :288
    hasFence = false // invalidateQueries -> getDeviceFence returns null (:289)
  } else {
    removeError = true // :292
  }
}

// ---- invariants (checked in every state) ------------------------------------

export const typeOk = () =>
  (hasFence === true || hasFence === false) &&
  (storedCenter === 0 || storedCenter === 1) &&
  (storedRadius === 200 || storedRadius === 300 || storedRadius === 400) &&
  (storedName === "" || storedName === "a" || storedName === "b") &&
  (queryStatus === "loading" || queryStatus === "success" || queryStatus === "error") &&
  (center === null || center === 0 || center === 1) &&
  (pending === null || pending === 0 || pending === 1) &&
  (picked === true || picked === false) &&
  (editing === true || editing === false) &&
  (radius === 200 || radius === 300 || radius === 400) &&
  (name === "" || name === "a" || name === "b") &&
  (nameError === true || nameError === false) &&
  (submitError === true || submitError === false) &&
  (saveInflight === true || saveInflight === false) &&
  (removeInflight === true || removeInflight === false) &&
  (dialogOpen === true || dialogOpen === false) &&
  (removeError === true || removeError === false) &&
  (realtimeStatus === "loading" || realtimeStatus === "success" || realtimeStatus === "error") &&
  (fallbackFix === null || fallbackFix === 0 || fallbackFix === 1) &&
  (lastFix === null || lastFix === 0 || lastFix === 1) &&
  saveStarted >= 0 && saveSettled >= 0 && saveSettled <= saveStarted &&
  removeStarted >= 0 && removeSettled >= 0 && removeSettled <= removeStarted

// The code's busy guards: one save and one remove mutation at a time
// (save guard :250, remove guard :285).
export const noDoubleSave = () => saveStarted <= saveSettled + 1
export const noDoubleRemove = () => removeStarted <= removeSettled + 1

// A save in flight carries exactly the payload captured at submit, and the
// committed center it was captured from cannot move while the request is on the
// wire (pickCenter only sets pending; cancelEdit and the settle never touch center).
export const inflightMeansPayload = () =>
  saveInflight === (savePayload !== null)
export const payloadCenterIsCommittedCenter = () =>
  savePayload === null || (savePayload as { center: Point }).center === center

// dirty (:120-128) is the Save-enable signal (FenceTabContent.vue:86/:96 disables the
// button on !dirty). It must be true whenever the form state that save() would
// submit differs from the stored fence. The code's dirty never compares the
// committed center against the stored center, so a center that was committed by a
// save (or a pick saved under a still-stale refetch) can read as "not dirty" while
// the editor shows a different location than the stored fence.
export const dirtyIsFalseOnlyWhenFormMatchesStored = () => {
  const specDirty =
    pending !== null ||
    (hasFence ? center !== storedCenter || radius !== storedRadius || name !== storedName : center !== null)
  return !specDirty || codeDirty()
}

// ---- step properties ---------------------------------------------------------

// Cancel with a stored fence must return the editor to the stored values
// (useFenceEditor.ts:218-229; test 'enters the editor from Edit and returns to the
// stored fence view on Cancel' in pages/devices/[id]/fence.test.ts:842-886).
// The step pattern (pending non-null -> null with center, picked, the in-flight
// flag and the save counter untouched, and nameError false afterwards) is unique
// to cancelEdit: a save() step either commits pending to center and flips picked
// (excluded by the center/picked checks, or by the counter and in-flight checks
// when the pending point equals the current center) or fails validation and
// leaves nameError true. nameError false afterwards holds for every cancel
// because the stored-fence branch always calls resetErrors.
/** @always */
export const cancelRestoresStoredFields = (
  before: {
    pending: Point | null
    center: Point | null
    picked: boolean
    hasFence: boolean
    saveInflight: boolean
    saveStarted: number
  },
) =>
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

// A failed save keeps the editor open and shows the error
// (:273-275; the form-errors tests expect the alert to persist).
/** @always */
export const failedSaveKeepsEditing = (
  before: { saveInflight: boolean; editing: boolean },
) =>
  !(before.saveInflight && saveInflight === false && submitError === true) ||
  editing === before.editing

// A failed remove keeps the dialog open and shows the error in it
// (:291-293; the dialog only closes on success at :288).
/** @always */
export const failedRemoveKeepsDialog = (before: { removeInflight: boolean }) =>
  !(before.removeInflight && removeInflight === false && removeError === true) || dialogOpen === true

// A successful save closes the editor and leaves the stored fence equal to the
// submitted values (:262-272, refetch folded into the settle).
/** @always */
export const successfulSaveEchoesStored = (
  before: { saveInflight: boolean; saveSettled: number; savePayload: { center: Point; radius: Radius; name: Name } | null; center: Point | null },
) => {
  if (!(before.saveInflight && saveInflight === false && submitError === false && saveSettled === before.saveSettled + 1)) return true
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

// A fix that arrives after the user picked (pending) or saved (picked) must never
// move the center - seedFix's own guard (:77) plus the one-shot seeding watch.
// Test 'never lets a late fix overwrite a saved pick' (fence.test.ts:608-630).
/** @always */
export const fixCannotStealCommittedCenter = (
  before: { lastFix: Point | null; picked: boolean; pending: Point | null; center: Point | null },
) =>
  lastFix === before.lastFix ||
  !(before.picked || before.pending !== null) ||
  center === before.center

// While no fence exists and the user has not picked or saved, an available device
// fix must seed the center (seedFix :76-81; tests 'shows the reverse-geocoded
// address seeded from the realtime fix' :448-462 and 'seeds from the day last track
// point when the realtime route fails' :499-505). The seeding watch's
// realtime-error branch (:98) marks the one-shot seed as done WITHOUT seeding, so a
// fix that arrives after that mark is silently dropped.
/** @always */
export const availableFixSeedsCenter = (
  before: {
    lastFix: Point | null
    hasFence: boolean
    queryStatus: QueryStatus
    picked: boolean
    pending: Point | null
    center: Point | null
  },
) =>
  lastFix === before.lastFix ||
  before.hasFence ||
  before.queryStatus !== "success" ||
  before.picked ||
  before.pending !== null ||
  before.center !== null ||
  center === lastFix

// ---- bound -------------------------------------------------------------------

// At most one save and one remove START per run: the busy guards are modeled
// inside save()/removeFence(), so a second start while in flight is a guard
// stutter and noDoubleSave/noDoubleRemove hold by construction; the bound keeps
// the search finite without weakening the checked guards. States past the bound
// are still checked, just not expanded.
/** @constraint */
export const bounded = () => saveStarted < 2 && removeStarted < 2
