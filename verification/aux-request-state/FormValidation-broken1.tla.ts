// Model of apps/website/src/composables/useFormValidation.ts at commit 2e8bdfa.
//
// validate() and validateField() both read data.value synchronously, then
// await safeParseAsync before writing errors. TLA-ts runs an async function as
// one atomic step, so each call is split: startValidate/startValidateField
// record the data snapshot and enqueue a parse job; completeJob is the
// post-await continuation. Jobs complete in call order (FIFO), which is what
// identical-shaped sync-schema parses guarantee: every safeParseAsync on the
// same schema object takes the same number of microtask hops, so the oldest
// call resumes first and the newest call's write lands last. editData is the
// environment (user typing / programmatic data changes) between the calls;
// setSubmitError is the page assigning the server error, as the tests do.
//
// The schema is abstracted to a two-field object of per-field validators, like
// every schema the repo passes today (checked: no async valibot operators in
// apps/website/src). Field values are "" (invalid) or "ok"; a parse of a field
// yields exactly one issue iff the field is "", which is what object schemas
// of independent per-field pipes produce.
//
// Line references are to useFormValidation.ts.

type Field = "" | "ok"

let data: { name: Field; content: Field } = { name: "", content: "" } // :22 data ref
let nameErr = false // :23 errors record has an entry for "name"
let contentErr = false // ... and for "content"
let submitError: "" | "srv" = "" // :24
let jobs: { kind: "v" | "f-name" | "f-content"; seq: number; dname: Field; dcontent: Field }[] = []
let callSeq = 0 // MODEL ONLY: number of started parse jobs
let lastKind: "none" | "v" | "f-name" | "f-content" = "none" // MODEL ONLY bookkeeping
let lastName: Field = "" // MODEL ONLY: last completed call's data snapshot
let lastContent: Field = ""
let lastSeq = 0 // MODEL ONLY: last completed job's start order
let submitSet = false // MODEL ONLY: submitError assigned since the last validate start

/**
 * Search bound, not a code guard: states with callSeq = 4 (one push past the
 * bound) are still generated and checked, but not expanded, so behaviours are
 * truncated after the fourth parse start.
 */
/** @constraint */
export const bounded = () => callSeq <= 3

// validate() synchronous prefix (useFormValidation.ts:30-32)
export const startValidate = () => {
  submitError = "" // :31 submitError.value = ''
  submitSet = false
  callSeq += 1
  jobs = [...jobs, { kind: "v", seq: callSeq, dname: data.name, dcontent: data.content }] // :32 parse of data.value read now
}

// validateField(path) synchronous prefix (useFormValidation.ts:52-53); it does
// not clear submitError (tested: useFormValidation.test.ts:34-40).
export const startValidateField = (path: "name" | "content") => {
  callSeq += 1
  jobs = [
    ...jobs,
    { kind: path === "name" ? "f-name" : "f-content", seq: callSeq, dname: data.name, dcontent: data.content },
  ]
}

// Post-await continuation of whichever parse resolves (useFormValidation.ts:33-66).
// Jobs resolve in call order, so the head of the queue completes first.
export const completeJob = () => {
  const job = jobs[jobs.length - 1]
  if (job === undefined) return
  jobs = jobs.slice(0, jobs.length - 1)
  lastKind = job.kind
  lastName = job.dname
  lastContent = job.dcontent
  lastSeq = job.seq
  if (job.kind === "v") {
    // validate() writes the whole first-issue-per-path record (useFormValidation.ts:34-46):
    // each invalid field gets its message, each valid field is absent.
    nameErr = job.dname === ""
    contentErr = job.dcontent === ""
  } else if (job.kind === "f-name") {
    // validateField("name"): copies the current record, deletes the path,
    // re-adds it iff the parse found an issue for it (useFormValidation.ts:54-64).
    // The other field's entry is carried over untouched.
    nameErr = job.dname === ""
  } else {
    contentErr = job.dcontent === ""
  }
}

// Environment: the caller mutates data between calls (user typing, watchers).
export const editData = (field: "name" | "content", value: Field) => {
  if (field === "name") data = { name: value, content: data.content }
  else data = { name: data.name, content: value }
}

// Environment: the page assigns submitError after a failed server call
// (useFormValidation.test.ts:42-47 accepts outside writes).
export const setSubmitError = () => {
  submitError = "srv"
  submitSet = true
}

// resetErrors() (useFormValidation.ts:68-71)
export const resetErrors = () => {
  nameErr = false
  contentErr = false
  submitError = ""
  submitSet = false
  lastKind = "none" // MODEL ONLY: the reset supersedes the last completed call
}

// The field(s) the last completed call validated carry the right error for the
// data snapshot that call parsed: wholesale after validate, per-path after
// validateField. Errors may legitimately lag later data edits until the next
// call, so only the last call's own snapshot is checked.
export const errorsMatchLastCall = () => {
  if (lastKind === "none") return true
  if (lastKind === "v") return nameErr === (lastName === "") && contentErr === (lastContent === "")
  if (lastKind === "f-name") return nameErr === (lastName === "")
  return contentErr === (lastContent === "")
}

// A non-empty submitError always traces to a setSubmitError after the most
// recent validate() start (validate clears it first, useFormValidation.ts:31).
export const submitErrorBookkeeping = () => (submitError !== "") === submitSet

// No stale overwrite: once every started parse has completed, the last
// completed call is the most recently started one. With call-order completion
// this holds structurally; the property is what out-of-order parse resolution
// (an async schema) would break, because the code has no staleness counter.
export const lastCompletedIsLatestStarted = () => jobs.length > 0 || lastSeq === callSeq
