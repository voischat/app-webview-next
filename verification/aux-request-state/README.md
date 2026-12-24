# Aux request state models

Four TLA-ts models of the auxiliary request-state slice at commit `2e8bdfa`
(branch `tls-ts-coverage-bug-audit`). Each file is checked on its own state
space; one command runs all four. The repo precedent is
[`../renew-payment/`](../renew-payment/) (TLC on `useWechatRenewPayment`); these
models use tla-ts 0.0.24 (`tla` catalog dependency) instead, so no Java is
needed.

## What is covered

| Model file               | Source                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `AuxRequestState.tla.ts` | `apps/website/src/composables/usePointAddress.ts` (request counter, cache, clear, stale guards)              |
| `AmapLoad.tla.ts`        | `apps/website/src/composables/useAMap.ts` `loadAMap` module-level single flight (lines 165-195)              |
| `GeocodeRetry.tla.ts`    | `apps/website/src/composables/useAMap.ts` `reverseGeocode` bounded retry chain (lines 197-221)               |
| `FormValidation.tla.ts`  | `apps/website/src/composables/useFormValidation.ts` (`validate`/`validateField`/`resetErrors`/`submitError`) |

Existing behaviour and intent are taken from `useAMap.test.ts`
(`useFormValidation.test.ts`, `apps/website/src/composables/`) and the consumers
`apps/website/src/components/device/DeviceMapPage.vue`,
`apps/website/src/pages/devices/[id]/track.vue`,
`useFenceEditor.ts`, `ReportTargetForm.vue`, `CategoryReportForm.vue`,
`add-phone.vue`. There is no `usePointAddress.test.ts`; its properties come from
the code and the consumer call sites (`load` on subject selection/panel expand,
`clear` when no subject, `clearCache` on date change).

## Run

```sh
pnpm exec tla 'verification/aux-request-state/AuxRequestState.tla.ts' \
  'verification/aux-request-state/AmapLoad.tla.ts' \
  'verification/aux-request-state/GeocodeRetry.tla.ts' \
  'verification/aux-request-state/FormValidation.tla.ts' -noTE
```

Result at commit `2e8bdfa` (exit code 0, every search finished with
`0 states left on queue`):

| Model           | States generated | Distinct states | Depth |
| --------------- | ---------------: | --------------: | ----: |
| AuxRequestState |              461 |              73 |     5 |
| AmapLoad        |                9 |               8 |     5 |
| GeocodeRetry    |               11 |              11 |     6 |
| FormValidation  |          378,121 |          37,864 |    15 |

## AuxRequestState.tla.ts — usePointAddress

`usePointAddress()` keeps per-instance state, so the model is one instance.
The `await reverseGeocode(point)` boundary is split: `beginLoad` is the
synchronous prefix of `load()` (`++request`, cache lookup, `address`/`pending`
writes) and `resolveLoad` is the post-await continuation that re-checks the
counter. `clear` and `clearCache` run between them exactly as the UI event
handlers can. Two abstract points (`"p1"`, `"p2"`) and two resolved texts
(`"a"`, `"b"`, non-empty like every real resolution) keep the space finite.

| Action        | Code (usePointAddress.ts)                                                                                                           |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `beginLoad`   | `:11-21` sync prefix: `current = ++request`, cache hit writes `address`/`pending`, miss clears `address` and sets `pending`         |
| `resolveLoad` | `:22-32` post-await: failure path `:28-31`, success path `:23-27` with the cache write at `:24` **before** the stale check at `:25` |
| `clear`       | `:35-39` bumps the counter, empties the view, keeps the cache                                                                       |
| `clearCache`  | `:41-43` empties only the cache                                                                                                     |

Properties (all hold; every counterexample is a stale-write the real code
prevents with the `current !== request` checks at `:25` and `:29`):

- `addressMatchesLatest` — a non-empty `address` was written by the request
  whose counter value equals `request`. Every counter bump is accompanied by
  either an empty address or a write under the just-issued request, so no
  address can outlive its request. This is "address matches the latest load
  request"; the consumers render `address.value` for the currently selected
  subject (track.vue `:302`, DeviceMapPage.vue `:367`).
- `pendingMatchesFlight` — `pending` is true exactly when a load with the
  current counter value is still awaiting. The miss path sets both together;
  every `pending = false` write either bumps the counter (cache hit, clear) or
  settles that flight.
- `pendingImpliesEmptyAddress` — while loading, the view shows no leftover
  address; `address` is only written together with `pending = false`.

### Bounds and assumptions

- `@constraint bounded = () => request <= 2` truncates the search after the
  third counter bump: states with `request = 3` are generated and checked but
  not expanded. Two bumps explore every two-load/two-clear interleaving; the
  three-bump pattern is the same race repeated. In tla-ts 0.0.24 the
  `@constraint` tag limits expansion but the boundary states still enter the
  graph, which is why the flight slots cover current values 1..3.
- Model-only bookkeeping (`writtenBy`) records which request `address`
  reflects; `resolveLoad` stamps it with its own `c`, so a mutated stale guard
  is visible to `addressMatchesLatest`.
- Cache entries hold `"a"`/`"b"` (success-only writes, `:24`); failure never
  writes the cache; stale successes still write it (`:24` before `:25`), so the
  model writes the cache on both stale and fresh successes.
- The `toFixed(6)` cache key is abstracted to point identity; two points closer
  than ~1e-6 degrees share a key by design.

### Left out

Point key construction (`toFixed` collisions at the 1e-6 boundary), the
infinite-lifetime cache growth (see findings), a geocoder callback that never
fires (real code has no timeout: `pending` would stay true forever), and
multiple composable instances (each page mounts its own).

## AmapLoad.tla.ts — useAMap.loadAMap single flight

`amapInstance` and `loadingPromise` are module state shared by every
`useAMap()` caller (MapCanvas, reverseGeocode, useFenceEditor), so the model
state is module-level. `loadAMap`'s body is synchronous up to
`return loadingPromise`, so one tick cannot run two guards past each other;
the loader promise settles later, modelled as `resolveLoad`.

| Action        | Code (useAMap.ts)                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| `beginLoad`   | `:170` loaded guard, `:171` in-flight guard, `:175` missing-key throw (no state change), `:179` loader issue |
| `resolveLoad` | `:184-192` `.then` sets `amapInstance` on success, `.finally` clears `loadingPromise`                        |

Properties (all hold):

- `noConcurrentLoader` — at most one `loadAMapSdk` call is unsettled
  (`loaderCalls <= loaderSettled + 1`). Mirrors the `:171` guard; the tests
  join the same promise rather than re-issuing.
- `loadedOnlyAfterSuccess` — `amapInstance` is assigned only inside the
  `.then` of a successful load (`:184-189`); a failed load leaves it null so
  the next call retries (`:190-192` `.finally` clears `loadingPromise` on both
  outcomes).
- `callsMatchFlight` — every guarded `beginLoad` issues exactly one loader
  call and a settled call leaves no phantom in-flight promise.

`envConfigured` is an uninitialised state (2 initial states) standing for the
build-time `VITE_AMAP_KEY`/`VITE_AMAP_SECURITY_CODE` pair: the code must work
from either starting point. With the pair missing the real code throws its own
'AMap key is not configured' error before touching state (`:175`); an own
throw changes nothing, so the model guard is a plain return.

### Bounds and assumptions

- `@constraint bounded = () => loaderCalls <= 2`: states with `loaderCalls = 3`
  are generated and checked but not expanded. Retry-after-failure is the
  two-call behaviour and is fully explored.
- `resolveLoad(ok: false)` covers both a loader rejection and a `.then`
  callback failure (e.g. a loader result without `Browser`): in both,
  `amapInstance` stays null and `loadingPromise` is cleared.

### Left out

`window.forceWebGL` / `window._AMapSecurityConfig` writes (`:177-178`, window
globals re-set on every attempt, kept intentionally per
`docs/engineering` — see the forceWebGL removal plan), the `console.log`
line, promise identity across callers, and a loader call that never settles
(real code has no timeout on `loadingPromise`).

## GeocodeRetry.tla.ts — reverseGeocode bounded chain

| Action            | Code (useAMap.ts)                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `attemptSucceeds` | `:205-211` resolve branch of the getAddress callback                                                                           |
| `attemptFails`    | `:212-218` catch: sleeps `retryBaseMs * 2 ** (attempt - 1)` (`:216`) for attempts 1-4, `:220` throws `lastError` after the 5th |

Properties (all hold):

- `rejectsAfterFullBackoff` — rejection happens only after the full
  800+1600+3200+6400 = 12000 ms backoff; no earlier failure rejects and the
  fifth failure adds no sleep. `useAMap.test.ts:25-38` drives exactly this
  chain with fake timers.
- `resolvesBeforeExhaustion` — a success resolves within the five attempts.
- `chainBounded` — five attempts, no sixth.

Bounds: none needed — the loop is inherently finite (attempt ≤ 5, cumulative
backoff in the literal union `0 | 800 | 2400 | 5600 | 12000`).

Left out: a callback that never fires (the promise would stay pending; the
real code has no timeout around `getAddress`), `console.warn` output, and the
reuse of one `Geocoder` instance across attempts (stateless service call).

## FormValidation.tla.ts — useFormValidation

The schema is abstracted to a two-field object of independent per-field
validators, the shape every schema in the repo has today (checked: no async
valibot operators anywhere in `apps/website/src`; `field-schema.ts`,
`ReportTargetForm.vue`, `CategoryReportForm.vue`, `add-phone.vue` are all
sync `object({...pipe(...)})`). Field values are `""` (invalid) or `"ok"`;
a parse yields exactly one issue per invalid field.

`safeParseAsync` is split: `startValidate`/`startValidateField` snapshot
`data.value` (read at call time, `:32`/`:53`) and enqueue a parse job;
`completeJob` is the post-await continuation. **Jobs complete in call order
(FIFO)** — identical-shaped sync-schema parses take the same number of
microtask hops, so the oldest call resumes first and the newest call's write
lands last. `editData` is the environment between calls (user typing);
`setSubmitError` is the page assigning the server error, as the tests do
(`useFormValidation.test.ts:42-47`).

| Action               | Code (useFormValidation.ts)                                                                                                            |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `startValidate`      | `:30-32` clears `submitError` (`:31`), snapshots `data.value`, starts the parse                                                        |
| `startValidateField` | `:52-53` snapshots `data.value`, starts the parse; does **not** clear `submitError` (tested at `:34-40`)                               |
| `completeJob` (v)    | `:33-49` wholesale record: each invalid field gets its message, each valid field is absent                                             |
| `completeJob` (f)    | `:54-65` merge: copies the current record, deletes the path, re-adds it iff the parse found an issue for it; other fields carried over |
| `editData`           | environment: caller mutates `data` between calls                                                                                       |
| `setSubmitError`     | environment: page assigns `submitError` (tests do this directly)                                                                       |
| `resetErrors`        | `:68-71` clears field errors and `submitError`                                                                                         |

Properties (all hold):

- `errorsMatchLastCall` — the field(s) the last completed call validated carry
  the right error for the data snapshot that call parsed. Errors may
  legitimately lag later data edits until the next call, so only the last
  call's own snapshot is checked.
- `submitErrorBookkeeping` — a non-empty `submitError` always traces to a
  `setSubmitError` after the most recent `validate()` start (`:31` clears it
  first; tested at `useFormValidation.test.ts:12-21` and `:23-32`).
- `lastCompletedIsLatestStarted` — once every started parse has completed, the
  last completed call is the most recently started one, i.e. no stale call
  overwrote a newer result. This holds structurally under call-order
  completion; it is the property an out-of-order parse resolution would break
  (see findings — the composable has no staleness counter, unlike
  usePointAddress).

### Bounds and assumptions

- `@constraint bounded = () => callSeq <= 3`: states with `callSeq = 4` are
  generated and checked but not expanded; behaviours are truncated after the
  fourth parse start. Two overlapping calls (one `validate`, one
  `validateField`) and a follow-up call are fully explored.
- `lastKind` is set to `"none"` by `resetErrors` so `errorsMatchLastCall` reads
  the reset as superseding the last call — the reset is a first-class clear,
  not a validation outcome.
- Two `validate()` calls in one tick read the same `data.value` (no task can
  interleave between two synchronous prefixes), so one job of each kind covers
  every distinguishable outcome.

### Left out

`nextTick()` + `scrollToFirstError()` (`:47-48`, `:13-14`: DOM-only, no model
state), the `data` ref's deep reactivity (clone-once semantics are modelled by
the value snapshot), `validateField`'s boolean return, and out-of-order parse
resolution. See the findings report for why out-of-order resolution is the one
real fragility here and why it is not reachable with today's schemas.

## Mutation evidence

Like the `renew-payment` precedent, each property set was shown to reject a
broken variant (kept in this folder; run each with
`pnpm exec tla <file> -noTE`, expect exit 12 and the named invariant):

| Broken variant            | Mutation                                                       | Rejected by                    |
| ------------------------- | -------------------------------------------------------------- | ------------------------------ |
| `AuxRequestState-broken1` | stale-success guard removed (`:25`)                            | `addressMatchesLatest`         |
| `AuxRequestState-broken2` | stale-failure guard removed (`:29`)                            | `pendingMatchesFlight`         |
| `AmapLoad-broken1`        | in-flight join guard removed (`:171`)                          | `noConcurrentLoader`           |
| `AmapLoad-broken2`        | `loaded` set unconditionally on settle (success check dropped) | `loadedOnlyAfterSuccess`       |
| `GeocodeRetry-broken1`    | fourth backoff sleep shortened                                 | `rejectsAfterFullBackoff`      |
| `FormValidation-broken1`  | jobs complete out of call order (tail popped first)            | `lastCompletedIsLatestStarted` |
| `FormValidation-broken2`  | `validate()` no longer clears `submitError` (`:31`)            | `submitErrorBookkeeping`       |

## Coverage record

Covered files: `apps/website/src/composables/usePointAddress.ts`,
`apps/website/src/composables/useAMap.ts`,
`apps/website/src/composables/useFormValidation.ts`. Confirmed against the
production code at commit `2e8bdfa`; the change that added these models touches
tests and verification only. Move the commit forward only after
confirming the models still describe the code. Detailed findings:
`.tmp/tla-ts-swarm/aux-request-state.md`.
