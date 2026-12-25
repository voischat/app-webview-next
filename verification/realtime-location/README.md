# Realtime location model

`RealtimeLocation.tla.ts` models `apps/website/src/composables/useRealtimeLocation.ts` at
commit `2e8bdfa` plus the four fixes this model found (poll/renew generation guards,
clear-before-rearm, timers cleared on begin, retry budget reset on start). TLC checks every interleaving of
user taps, visibility changes, timer expiries and async responses that the single-threaded
event loop allows.

The composable is async, so the model splits each async function at its `await`:

- the synchronous pre-await segment becomes part of the invoking action,
- every response becomes an exported `resolve*` action carrying the outcome,
- every timer expiry becomes an exported `fire*` action.

This is what lets the checker explore the races the code permits — including the ones the
unit tests (which use fake timers and `await flush()`) cannot express.

## Covered files

- `apps/website/src/composables/useRealtimeLocation.ts` — the state machine of
  `useRealtimeLocation()` (status/running/generation/retry counters, `begin`, `poll`,
  `renew`, timers, visibilitychange handler, `stop`).
- Response kinds and errcode semantics from `apps/website/src/bridge/location-bridge.ts`
  (`LOCATION_ERR_INVALID = -1`, `LOCATION_ERR_PERMISSION_DENIED = 1001`) and the
  `@vois/webview-bridge` protocol types (`StartLocationRes`, `GetLocationRes`,
  `BridgeLocation`).

## Action to code

| TLA-ts action                        | Code                                                                                                                  |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `startTap`                           | `start()` guard, `running = true`, `void begin()` (`:350-358`)                                                        |
| `stopTap` / `visibilityHidden`       | `stop()` body (`:360-366`); the handler at `:371-372`; `onScopeDispose` at `:377`                                     |
| `visibilityVisible`                  | the visible branch of the handler (`:373-375`)                                                                        |
| `resolveBeginStart`                  | the continuation of `begin()` after `await withTimeout(source.start …)` (`:309-348`), all five outcome branches       |
| `resolveRenewStart`                  | the continuation of `renew()` (`:271-273`)                                                                            |
| `resolveGet`                         | the continuation of `poll()` (`:278-293`)                                                                             |
| `firePollTimer`                      | the `setTimeout` handles stored in the `pollTimer` slot (`:241`): poll reschedule `:293`, begin retries `:326`/`:331` |
| `fireRenewTimer`                     | the `renewTimer` handle (`:242`), scheduled by `scheduleRenewal` (`:259-262`)                                         |
| `beginBody` (helper)                 | `begin()`'s synchronous pre-await segment (`:304-308`)                                                                |
| `startBody` (helper)                 | `start()`'s body without the tap counter                                                                              |
| `stopBody` (helper)                  | `stop()`'s body                                                                                                       |
| `haltError` / `haltDenied` (helpers) | `status = 'error'                                                                                                     | 'denied'; running = false; release()`at`:310-315`/`:316-321`/`:334-337`/`:280-284` |

A call a guard rejects is a stuttering step, so the model needs no "ignored" action.

## State variables

`status`, `running`, `startRetries`, `permissionWaitRetries` and `point.time` mirror the
composable's refs/variables 1:1. Model-specific encodings:

- **`beginStarts: ('fresh' | 'stale')[]`** — the begin `source.start` responses in flight,
  tagged by generation. `generation` (`:245`) is bumped by every `begin()` entry (`:306`)
  and by `stop()` (`:363`); nothing reads its numeric value except the equality check at
  `:309`, so each pending response is tagged `fresh` (captured == current) or `stale` and
  re-tagged on every bump. `begins` counts the bumps and bounds the search.
- **`getPendings` / `renewStartPendings`** — in-flight `get`/renewal responses tagged by
  generation, like `beginStarts`. The fixed continuations check their captured generation
  as well as `running`.
- **`pollTimers: ('poll' | 'begin')[]` / `renewTimers`** — counts of _armed_ setTimeout
  handles. The fixed re-arms clear the stored handle first (`clearTimeout` before every
  re-arm) and `beginBody` calls `clearTimers()` on entry; counting handles instead of
  holding one keeps any missing clear visible as a second armed handle.

## Properties and why each must hold

| Property                                   | Statement                                                         | Why (tests / docs)                                                                                                                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `noTrackingWithoutStartOk`                 | `tracking` implies a begin-ok of the current generation           | `tracking` is written only at `:345`; a session without a successful start must never report tracking (test `opens a session with the defaults`, `useRealtimeLocation.test.ts:163`; test `stops after a native 1001…`, `:256`) |
| `singlePollTimer`                          | at most one armed handle on the pollTimer slot                    | one poll chain is the design (each reschedule replaces its own fired handle, `:293`); a second armed handle means a duplicate poll loop calling `get-location` every interval                                                  |
| `singleRenewTimer`                         | at most one armed renew handle                                    | `scheduleRenewal` is called once per begin-ok (`:346`) and once per renew-ok (`:273`), each replacing its own fired handle; a second armed handle means a duplicated renewal loop calling `start-location` every ~24 s         |
| `stoppedReleasesTimers`                    | `!running` implies no armed timers                                | `stop()`/halt paths call `release()` (`:364`, `:283`, `:313`, `:336`) which must clear the loops (test `stops polling for good once stop clears the timers`, `test.ts:343`; test `calls stop at every halt`, `:669`)           |
| `terminalHasNoPendingBegin`                | `denied`/`error` implies no fresh begin start in flight           | a terminal status produced while the current session's own start is unanswered can only come from stale evidence of a dead session                                                                                             |
| `retriesBounded`                           | `startRetries ≤ 3`, `permissionWaitRetries ≤ 12`                  | the guards at `:324`/`:329` must exist so a failing bridge cannot retry forever (test `revives from the error state`, `test.ts:324`)                                                                                           |
| `deniedUnsupportedSticky` (@always helper) | from `denied`/`unsupported` only an explicit user tap may restart | the visible handler must skip these statuses (`:373`; test `skips the refocus round after a denial`, `test.ts:281`)                                                                                                            |
| `pointTimeNeverDecreases` (@always helper) | point time never goes backwards, point never cleared              | the write guard `fix.time >= point.time` (`:288`) and "keeps the newest fix" (test `test.ts:192`)                                                                                                                              |

The two step properties are helpers combined into the single exported `@always`
property `safetyStepProperties`, so tla-ts's per-successor JS step check runs
once per transition instead of twice.

## Bounds and assumptions

- `@constraint small`: `begins < 7` (≈ three full begin cycles plus the retry burnout),
  `taps < 4`, pending-response/timer counts < 3–4. The dialog-wait budget of 12 is
  mirrored literally, but only its first ~6 increments are inside the begins bound — the
  cap comparison is verified, the exhaustive 12-step sequence is not.
- Fix times are reduced to two values (0, 1) — enough to detect a backwards point write.
- `hasSource` is a second initial universe (with/without a source), never assigned.
- All timer delays are abstracted: one `fire*` action per handle, whatever the delay.
- `immediate: true` (`:368`) is covered by any trace starting with `startTap`.

## What is left out

- `session` values and the interval/time clamps (`:227-231`, `:341-344`): delays are
  abstracted and no property reads them. Note: the response echo is trusted unclamped at
  `:342-344` — a contract-faithful native echoes clamped values, so this is hardening
  only, recorded in the findings report.
- `refreshPermission` (`:296-301`) and the `permission` ref: no guard or property reads
  the value; its generation guard has the same shape as begin's, which is modeled. The
  `permission` staleness risk is UI-only.
- The three concrete sources (`bridgeSource`, `debugLocationSource`,
  `browserLocationSource`) are abstracted to the `RealtimeLocationSource` interface
  (`:23-28`). `browserLocationSource`'s internal watch/settle machine (`:130-215`) is not
  modeled; its observable outcomes fold into the response kinds above. `source.stop` is
  synchronous and unobserved (the bridge source has no `stop` at all — the native session
  keeps running until its own expiry; protocol-level observation, not modeled).
- `coordType` writes (`:287`) — a passthrough write no property reads.
- Liveness/fairness: no `@eventually`/`@fair`. The model does not prove that a healthy
  session keeps polling; the unit tests cover the happy path.
- Vue reactivity itself (`shallowRef`/`ref` notification) — out of scope.

## Run

```sh
pnpm exec tla 'verification/realtime-location/RealtimeLocation.tla.ts' -noTE
```

Result (tla-ts 0.0.24, 1 worker, macOS arm64, 2026-12-25): exit 0,
147,694 states generated, **16,666 distinct states**, depth 19, 0 states left on queue.
All eight invariants hold (about 50s standalone, 60s in the parallel suite).

At commit `2e8bdfa` the same model exited 12: four invariants were violated
(`singlePollTimer`, `singleRenewTimer`, `stoppedReleasesTimers`,
`terminalHasNoPendingBegin`), while `noTrackingWithoutStartOk`, `retriesBounded`,
`deniedUnsupportedSticky` and `pointTimeNeverDecreases` held. The original
counterexample traces and their real-code mappings are in
`.tmp/tla-ts-swarm/realtime-location.md`; the five defects are pinned by new
regression tests in `useRealtimeLocation.test.ts` (stale get after restart, stale
denial, orphaned renewal timer on expiry, retry budget reset).

## What is not covered

No liveness: a bridge that never answers any request is outside the model (the real code
rides it out with `withTimeout` fallbacks). Message texts, the exact dialog-detection
string (`:323`), Vue rendering, and the native side of the bridge are out of scope.

## Coverage record

Covered file: `apps/website/src/composables/useRealtimeLocation.ts` at commit `2e8bdfa`
plus the poll/renew generation guards, clear-before-rearm, begin timer clearing and
retry-budget reset in `start()`. Move that commit forward only after confirming the
model still describes the code.
