# Device realtime-location models

Two TLA-ts models for the device realtime-location slice at commit `2e8bdfa` plus the two fixes this model found (`refresh()` device guard, `canRetry` in denied/error):

- `DeviceRealtimeLocation.tla.ts` models
  `apps/website/src/composables/useDeviceRealtimeLocation.ts` (query success/error, the
  fallback recent track point, device changes while a refetch or fallback is in flight,
  `refresh()`, and visibility polling), including the `@pinia/colada` 2.0.3 semantics the
  composable leans on.
- `SelfLocationStatus.tla.ts` models `useSelfLocationStatus`'s `canRetry` over the status
  machine of `useRealtimeLocation` (read-only for this slice).

TLC checks every interleaving of device changes, taps, poll ticks, visibility flips, and
async resolutions up to the stated bounds.

## Covered files

- `apps/website/src/composables/useDeviceRealtimeLocation.ts`
- `apps/website/src/composables/useSelfLocationStatus.ts`
- `apps/website/src/api/device.ts` `getDeviceRealtimeLocation` / `getRecentTrackPoint` /
  `TrackPoint` (read-only; modeled as their declared outcomes)
- `@pinia/colada` 2.0.3 `useQuery`/`fetch`/`refetch` semantics as used by the composable
  (`apps/website/node_modules/@pinia/colada/dist/index.mjs`, lines cited inline)

## Action to code

| Model action (DeviceRealtimeLocation)           | Code                                                                                                                                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `setDevice(d)`                                  | `deviceId` ref change; colada key change, entry seeding, and `watchEntry` refresh (`useDeviceRealtimeLocation.ts:13`, colada `index.mjs:674, 729-735`) |
| `realtimeOk(f)` / `realtimeErr()`               | the auto-fetch run resolving (colada `index.mjs:450-476`); query fn `device.ts:432-446`                                                                |
| `poll()`                                        | poll tick, `useDeviceRealtimeLocation.ts:68` (interval paused while hidden `:74-76`)                                                                   |
| `pollOk(f)` / `pollErr()`                       | the poll refetch run resolving                                                                                                                         |
| `refresh()`                                     | `refresh()` `:50-51`                                                                                                                                   |
| `refreshOk(f)`                                  | refetch success and the `:52` continuation (colada resolves a still-pending run with its own entry's state, `index.mjs:456-461`)                       |
| `refreshErr()`                                  | refetch error; colada's `errorCatcher` resolves with the **current** entry's state (`index.mjs:677-679`) and the `:53-56` continuation                 |
| `fallbackOk(p)` / `fallbackErr()`               | watcher fallback `.then`/`.catch` `:41-45`                                                                                                             |
| `refreshFallbackOk(p)` / `refreshFallbackErr()` | `refresh()`'s `getRecentTrackPoint` `.then`/`.catch` `:56-62`                                                                                          |
| `hide()` / `show()`                             | visibility watcher `:71-82`                                                                                                                            |
| `watchApply()` (helper)                         | the `watch` callback `:27-48`, folded into every action that can touch its deps (Vue flushes the watcher before the next macrotask event)              |

| Model action (SelfLocationStatus)       | Code                                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `hide()` / `show()`                     | `useRealtimeLocation.ts:368-374` visibilitychange → `stop()`/`start()`; visible start refuses denied/unsupported/not-idle states |
| `startOk` / `startDenied` / `startFail` | `begin()` outcomes `:342-349`, `:316-321`, `:334-338` (retry chain collapsed)                                                    |
| `pollFix` / `pollDenied` / `pollFail`   | `poll()` `:286-288`, `:280-285`, `:288-290` + exhausted `begin()` `:334-338`                                                     |
| `restart`                               | `useSelfLocationStatus.ts:49-52`, gated by the UI condition `DeviceMapPage.vue:577`                                              |

## Properties

- `noCrossDeviceLastFix` — `lastFix` must never hold a fix of another device. It is
  rendered as the device marker (`DeviceMapPage.vue:74`, `pages/devices/[id]/track.vue:60`),
  and the composable's own reset path (`:30-36`, test _drops the previous device fix when
  the device changes_, `useDeviceRealtimeLocation.test.ts:147-161`) establishes the rule.
  **Violated** — see Findings.
- `noFallbackWhileFine` — the `getRecentTrackPoint` fallback exists for the "realtime route
  failed" case (`:39` gate; tests `:137-145` _never starts the fallback_, `:163-173`
  _falls back … when the realtime route fails_). Holds under the model.
- Structural (guard-encoded, not separate exports): a fallback writes only under a
  same-device guard (`:43`, `:57`); the watcher-path fallback starts at most once per
  device visit (`fallbackDev`, `:39-40`); poll ticks only while visible (`:74-76`, test
  `:103-121`); `lastFix` is kept on a null poll answer (`:37-38`, test `:123-135`); the
  realtime fix wins again on recovery (test `:175-191`).
- `failureStatesOfferRetry` (SelfLocationStatus) — denied and error title texts both
  promise 点此重试 / 点击重试 (`useSelfLocationStatus.ts:29, :31`) and
  `DeviceMapPage.vue:577-585` renders the retry button under `canRetryRealtime`; the tests
  `:96-101`, `:103-129` assert `canRetry = true` in those states (with no fix present).
  **Violated** when a fix was obtained before the failure — see Findings.

## Bounds and assumptions

- Two devices (`1 | 2`); the races need only two. `deviceId = null` (disabled query) is
  excluded: it resolves `null` immediately and never fetches.
- Fix payloads collapse to ownership (`qData: none|fix`) because a query entry only ever
  holds data of its own key (colada `state` computed, `index.mjs:681-685`; refetch runs
  write the entry they were started on). `lastFix: none|self|other` carries the only
  cross-device risk.
- Per-device entry cache `0 empty / 1 success+fix / 2 success+null / 3 error`, seeded into
  the live state on key change. A cached success is treated as fresh (no auto-fetch on
  revisit): colada's `staleTime` is 5s (`index.mjs:90`) and the composable polls every 10s,
  so a revisit within 5s behaves exactly like this; a stale cache only adds one more
  same-key resolution, which is the empty-entry path's ordering and is covered by
  `realtimeOk/realtimeErr`.
- Colada's fresh-data `refresh()` on key change reuses an in-flight pending run
  (`index.mjs:430-433`); modeled by the seeded status + `autoRf`.
- The status/domain encoding for flights: `0 = none`, otherwise the device the flight
  belongs to; a resolution applies to the live state only when the flight's device is
  still current (mirrors colada writing the entry it was started on).

## What is left out

- Exact colada behavior when two runs race on one entry: only the latest-started run is
  applied by colada (`fetch` aborts `entry.pending`, `index.mjs:443-447`), and a superseded
  run resolves with the entry's state at its resolution. The model lets either resolution
  land last and uses the run's own outcome; the difference is same-key and device-local,
  so it cannot change any modeled property verdict.
- Auto-fetch runs abandoned by a key change are dropped instead of resolved later; their
  outcomes are device-local (they write the old entry only), so no modeled property can be
  affected. An ABA return to a device re-arms through the cache seeding.
- A cached error's preserved data is dropped in the cache encoding (`cacheN = 3` seeds
  `qData = 0`); err-with-data only adds a same-device `lastFix` assignment the watcher
  performs anyway.
- colada's own `refetchOnWindowFocus` stale-refresh on becoming visible is superseded by
  the composable's immediate refetch (same entry, `fetch` aborts and replaces), so one
  request survives — modeled as the single `show()` refetch.
- More than two devices; `options.poll === false` consumers; liveness/fairness (a bridge
  or HTTP request that never resolves is outside the model, as in the renew-payment
  precedent); `TrackPoint` payload shape.
- SelfLocationStatus: the `unsupported` status and no-source path (constant endpoints),
  the `begin()` retry chain's intermediate states, the 30s renew cycle, and the fix
  time-ordering rule (`fix.time >= point.time`) — none interact with `canRetry`.

## Run

From the repo root:

```sh
pnpm exec tla verification/device-realtime-location/DeviceRealtimeLocation.tla.ts -noTE
pnpm exec tla verification/device-realtime-location/SelfLocationStatus.tla.ts -noTE
```

Exact results (2026-12-24, TLC2 0.0.24 tla-ts, 1 worker):

| Spec                            | Result                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------- |
| `DeviceRealtimeLocation.tla.ts` | exit 0 — 257855 states generated, 22340 distinct states, depth 18, 0 states left on queue |
| `SelfLocationStatus.tla.ts`     | exit 0 — 56 states generated, 19 distinct states, depth 7, 0 states left on queue         |

Before the fixes, both models violated their properties: `noCrossDeviceLastFix`
(exit 12, 112 distinct, depth 4) and `failureStatesOfferRetry` (exit 12, 14
distinct, depth 5). The fixed models keep the same invariants and pass.

## Findings

1. **`refresh()` writes a previous device's fix into `lastFix`** —
   `useDeviceRealtimeLocation.ts:52` assigns `result.data` with no device check. TLC trace
   (exit 12): `refresh()` on device 1 → `setDevice(2)` (watcher reset) → `refreshOk(1)` →
   `lastFix = 2` (another device's fix) while `curDev = 2`. The refetch promise still
   resolves with its own entry's state after the key changed (colada `index.mjs:456-461`),
   and no watcher run corrects it until device 2's entry next changes. With device 2
   cached as success-with-null (device offline), nothing ever corrects it: every poll
   answers null and the fallback never starts on success. The two sibling writes (`:43`,
   `:57`) already guard with `toValue(deviceId) === id`; `:52` is the one unguarded write.
2. **`canRetry` is false for denied/error states that follow a fix** —
   `useSelfLocationStatus.ts:45-47` requires `point == null`, but
   `useRealtimeLocation.ts:280-285` (poll denied) and `stop()` `:360-366` leave `point`
   set. Trace (exit 12): tracking → `pollFix` → `pollDenied` → denied with a fix →
   `canRetry = false` while the title promises 点此重试 and the retry button is hidden.

Both findings were fixed in the app code and pinned by regression tests:
`useDeviceRealtimeLocation.refresh()` now captures the device before the await
and discards a result for a changed device; `useSelfLocationStatus.canRetry`
stays true for `denied`/`error` regardless of a retained point. Details and
original traces: `.tmp/tla-ts-swarm/device-realtime-location.md`.
