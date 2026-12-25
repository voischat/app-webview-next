# Formal verification coverage with tla-ts

Models in this directory check the state machines of `apps/website/src` with
[tla-ts](https://tla-ts.com) (`tla` 0.0.24, a root devDependency), which runs a
TypeScript TLA+ interpreter and model checker with no JVM. `RenewPayment.tla`
keeps the original TLA+ module and is checked by the same tool.

## Run

```sh
vp run verify:tla      # every model, the -broken variants, and renew-payment
vp run verify:formal   # renew-payment spec and its mutation proof only
pnpm exec tla "verification/<folder>/<Model>.tla.ts" -noTE
```

`verification/verify.mjs` exits 0 only when every canonical model passes, every
`*-broken*.tla.ts` variant is rejected with exit 12 by an invariant, and the
renew-payment verifier accepts the spec while rejecting both broken guards.
The `.tla.ts` models are formatted and linted by `vp check`, with two rules
disabled for them: `anti-slop/require-safety-comment-for-type-assertion`, because
tla-ts models narrow arithmetic into finite-domain unions with `as` casts, and
`eslint/no-unassigned-vars`, because an uninitialized typed `let` is how a
tla-ts model declares an environment constant that starts at every value of its
type. The no-comments rule allows only tla-ts's own JSDoc directives
(`@constraint`, `@always`); each folder README carries the action-to-code
mapping and the models stay comment free outside those directives.

## Coverage

| Model                                                    | Source under test                                                                          | Distinct states | Result                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------: | -------------------------------------------------- |
| `realtime-location/RealtimeLocation.tla.ts`              | `composables/useRealtimeLocation.ts`                                                       |          16,666 | pass; 5 defects found and fixed                    |
| `device-realtime-location/DeviceRealtimeLocation.tla.ts` | `composables/useDeviceRealtimeLocation.ts`                                                 |          22,340 | pass; cross-device fix leak found and fixed        |
| `device-realtime-location/SelfLocationStatus.tla.ts`     | `composables/useSelfLocationStatus.ts`                                                     |              19 | pass; hidden retry found and fixed                 |
| `fence-editor/FenceEditor.tla.ts`                        | `composables/useFenceEditor.ts` + `FenceTabContent.vue`, `DeviceMapPage.vue`               |          22,696 | pass; 3 defects found and fixed                    |
| `page-params/PageParams.tla.ts`                          | `composables/usePageParams.ts`                                                             |           2,357 | pass                                               |
| `page-params/PageBack.tla.ts`                            | `composables/usePageBack.ts` + `main.ts`                                                   |              57 | pass; stale session start found and fixed          |
| `account-session/AccountSession.tla.ts`                  | `useAccounts`, `useAccountRegistry`, `useAccountProfile`, `auth/index.ts`, `api/client.ts` |          95,790 | pass; 2 defects found and fixed                    |
| `account-session/AccountMerge.tla.ts`                    | `auth/accounts.ts` `mergeAccount`                                                          |              16 | pass; userId wipe found and fixed                  |
| `bridge-token/BridgeToken.tla.ts`                        | `bridge/client.ts`, `bridge/index.ts`, `auth/index.ts`                                     |             255 | pass                                               |
| `bridge-token/BridgeTokenFetch.tla.ts`                   | `api/client.ts` errcode-31 invalidation                                                    |           1,142 | pass; stale 31 found and fixed                     |
| `weila-session/WeilaSession.tla.ts`                      | `weila/core.ts`                                                                            |             810 | pass; 5 defects found and fixed                    |
| `weila-session/FeatureProbe.tla.ts`                      | `bridge/feature-bridge.ts` + `useOpenSession.ts`                                           |             974 | pass                                               |
| `webview-bridge/WebviewBridge.tla.ts`                    | `composables/useWebviewBridge.ts` `mirrored`                                               |          36,408 | pass                                               |
| `aux-request-state/AuxRequestState.tla.ts`               | `composables/usePointAddress.ts`                                                           |              73 | pass                                               |
| `aux-request-state/AmapLoad.tla.ts`                      | `composables/useAMap.ts` `loadAMap`                                                        |               8 | pass                                               |
| `aux-request-state/GeocodeRetry.tla.ts`                  | `composables/useAMap.ts` `reverseGeocode`                                                  |              11 | pass                                               |
| `aux-request-state/FormValidation.tla.ts`                | `composables/useFormValidation.ts`                                                         |          37,864 | pass                                               |
| `renew-payment/RenewPayment.tla`                         | `composables/useWechatRenewPayment.ts` + `bridge/payment-bridge.ts`                        |             116 | pass; TLC replaced by tla-ts, 341 generated states |

`verify.mjs` runs one tla-ts child process per model, up to six at a time, and
keeps tla-ts's default single worker inside each process: `-workers auto` (and
`-workers 2`) hit an internal `TlaError` on models with object state at 0.0.24.
On Apple arm64 a full run took 389.5s to 450.7s sequentially, then 201.2s and
244.1s with the process pool, then 67.4s and 61.6s after combining each model's
`@always` step properties into a single exported check. Every run passed 17
tla-ts models and rejected 7 broken variants with the same 237,486 distinct
states.

The `@always` change matters because tla-ts evaluates every exported `@always`
through its JS-semantics step check on every generated successor: `FenceEditor`
had six (about 180s of its 200s) and `RealtimeLocation` two. Combining the
helpers behind one exported property keeps all checks and the same state graph.
TypeScript compilation is under 0.4s per model. Wall time is now about a minute,
bounded by `AccountSession.tla.ts` and `FenceEditor.tla.ts` (about 60s to 66s
each); `vp run` may replay a cached result when inputs are unchanged, so pass
`--no-cache` when timing.

Each model folder has a README with its action-to-code mapping, properties,
bounds, assumptions, and what it leaves out. `aux-request-state` and
`renew-payment` also keep broken variants whose rejection proves the
invariants are live.

## Defects found and fixed

All of these were found by a model failing against the `2e8bdfa` code, fixed
in the app with a regression test, and confirmed by the model passing.

| Defect                                                                                                                                                                                                  | Fix site                                                                                                       | Regression test                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| A stale errcode 31 cleared a session it did not belong to                                                                                                                                               | `api/client.ts` compares the session token with the request's used token                                       | `api/client.test.ts`                |
| Concurrent sign-ins: an older login completing later overwrote the newer one                                                                                                                            | `useAccounts.ts` module-level selection ticket; cached selection bumps it                                      | `useAccounts.test.ts`               |
| A userId-less re-login wiped the known `userId` of the merged account                                                                                                                                   | `auth/accounts.ts` keeps `account.userId ?? saved.userId`                                                      | `auth/accounts.test.ts`             |
| `page-back-session-start` leaked into a second document loaded in the same tab                                                                                                                          | `usePageBack.ts` stores the route path without query params and `main.ts` refreshes it on navigation           | `usePageBack.session.test.ts`       |
| Realtime location: stale `get` answers after stop→start duplicated polling or denied the fresh session; orphaned renewal timers doubled renewal; retry budget never reset                               | `useRealtimeLocation.ts`: generation guards, clear-before-rearm, begin clears old timers, start resets budgets | `useRealtimeLocation.test.ts`       |
| Device location: `refresh()` applied the previous device's fix after a device switch                                                                                                                    | `useDeviceRealtimeLocation.ts` discards a result whose device changed                                          | `useDeviceRealtimeLocation.test.ts` |
| Self location: `canRetry` was false for `denied`/`error` when an earlier fix remained                                                                                                                   | `useSelfLocationStatus.ts` keeps retry for failure states                                                      | `useSelfLocationStatus.test.ts`     |
| Fence editor: `dirty` ignored the committed centre and Cancel did not restore it; realtime error consumed the one-shot seed; save and remove could race; Cancel could run during a mutation             | `useFenceEditor.ts`, `FenceTabContent.vue`                                                                     | `pages/devices/[id]/fence.test.ts`  |
| Weila session: no-credentials start left the `pending` lock stuck; a kickout during login or init was overwritten, classified `init-failed`, leaked the core, or blocked retry while the old login hung | `weila/core.ts` detached `.finally` cleanup, attempt ids, live-core kick handler, lock release on kick         | `weila/core.spec.ts`                |

## Known gaps and observations

- `useFormValidation` has no staleness counter. Every schema today is
  synchronous, so results resume in call order and the model passes; adding an
  async validator would let an older call overwrite a newer one. Recorded in
  `aux-request-state/README.md`.
- Re-selecting a cached bridge account uses the token snapshot stored at the
  last bridge profile apply. A rotated native token answers 31 once and the
  fallback re-applies the profile; noted as minor.
- `useRealtimeLocation` hardening notes: the start echo is trusted unclamped,
  a fix without `time` would block later fixes, and no `stop-location`
  protocol message exists (native keeps the session until its own expiry).
- What the models leave out (Vue rendering, exact timer delays, concrete
  browser source internals, liveness/fairness, native services) is listed in
  each folder README. The four findings that remain unproven against the live
  native SDK (kickout ordering) are documented in `.tmp/tla-ts-swarm/weila-session.md`.
