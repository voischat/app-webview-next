# Weila session + feature probe model

`WeilaSession.tla.ts` models `apps/website/src/weila/core.ts` (`startWeilaSession`,
`ensureCore`, the `WL_EXT_KICKOUT_IND` handler) at commit `2e8bdfa` plus the
F1-F4 fixes the model found (released `pending` lock on a synchronous
no-credentials branch; attempt ids so a kick invalidates an in-flight start
without it being overwritten or reclassified, releases the lock so a retry can
start a new attempt while the kicked login is still pending, and handlers are
scoped to the live core so a dropped core's late event cannot disturb a newer
attempt).
`FeatureProbe.tla.ts` models `apps/website/src/bridge/feature-bridge.ts`
(`createFeatureSupport`, the module singleton, `setFeatureOverride`) plus the
opening guard of `apps/website/src/composables/useOpenSession.ts`. tla-ts 0.0.24
checks every interleaving of user starts, SDK promise settlements, kickout
events, probes and taps inside the stated bounds, with no JVM.

## What is verified (and what it found)

| Invariant                           | Meaning                                                                                                                    | Result            |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `PendingReleased`                   | the single-flight `pending` lock (core.ts:119,126,152) is released when an attempt completes                               | **violated** — F1 |
| `ReadyImpliesCore`                  | `loginState = ready` ⇒ `coreRef.value` is set                                                                              | **violated** — F2 |
| `ReadyImpliesUserInfo`              | `loginState = ready` ⇒ `loginUserInfo` is set                                                                              | holds             |
| `PendingConsistent`                 | a `pending` start is only visible as a busy phase or the kick announcement                                                 | holds             |
| `KickNotSwallowed`                  | after a kickout the session is not `ready` unless a start began after the kick                                             | **violated** — F3 |
| `FailedInitNoKick`                  | `init-failed` is never reported for a start a kick ran under                                                               | **violated** — F4 |
| `FailedLoginHasCore`                | `login-failed` is only chosen while the core exists (core.ts:150)                                                          | holds             |
| `StateMatchesSource` (FeatureProbe) | feature state always equals overrides applied over the current source of truth (wire answer, all-granted fill, or unknown) | holds             |
| `NoDoubleOpen` (FeatureProbe)       | the `opening` guard allows one `openSession` in flight per instance                                                        | holds             |
| `OpenAccounting` (FeatureProbe)     | every opened tap completes once; each completion closes the page or shows exactly one failure toast                        | holds             |

Counterexamples and code mapping live in
`.tmp/tla-ts-swarm/weila-session.md`.

## Action to code

### WeilaSession.tla.ts

| Action               | Code                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start`              | `startWeilaSession()` guards `pending`/ready/busy (core.ts:126-128); no-credentials branch core.ts:132-135 with the stale-assignment mechanics of core.ts:130 + 152; credentials branch core.ts:136-138 |
| `ensureCoreFastDone` | fast path `if (coreRef.value) return coreRef.value` (core.ts:40) resumed: `loginState = login-pending` (core.ts:139) + the synchronous `weila_login` call (core.ts:140-145)                             |
| `initOk`             | `weila_init` resolved (core.ts:99-116): `coreRef.value = instance` (114), `login-pending` (139), `weila_login` call (140-145)                                                                           |
| `initFail`           | `weila_init` rejected → catch, reason `init-failed` (core.ts:148-151), `finally` releases pending (152)                                                                                                 |
| `loginOk`            | `weila_login` resolved: `loginUserInfo` (146), `loginState = ready` (147), `finally` (152)                                                                                                              |
| `loginFail`          | `weila_login` rejected → catch, reason `coreRef.value ? 'login-failed' : 'init-failed'` (core.ts:150), `finally` (152)                                                                                  |
| `kickout`            | `WL_EXT_KICKOUT_IND` handler (core.ts:107-121): nulls core and user info, sets `failed/kicked`, invalidates an in-flight attempt and releases `pending` so a retry can start a new attempt              |
| `setCreds`           | environment: `debugCredentials()` (core.ts:30-37) flips because `import.meta.env.DEV`/`isWebviewDebug()`/env vars change                                                                                |

Continuation actions (`ensureCoreFastDone`, `initOk`, `loginOk`, `loginFail`)
are gated on _where the async body is suspended_ (`bodyPhase`, `initInFlight`,
`loginInFlight`), never on `loginState` — the real body does not re-check
state after an await. That is what lets a kickout delivered under an
in-flight start be overwritten by the body's tail, exactly as core.ts
does. `ensureCoreFastDone`/`initOk` also perform the `weila_login` call
because no await sits between `loginState = login-pending` and the call.

### FeatureProbe.tla.ts

| Action                   | Code                                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createSupport`          | `createFeatureSupport` (feature-bridge.ts:126-133) + `detectFeatureMode` (73-78); the singleton is created once (182)                                                                                                                           |
| `probe`                  | `support.probe` / `probeFeatureSupport` (feature-bridge.ts:168-170,189): `pending ??= run()` — the lock is never released; unsupported-bridge branch fills synchronously (142-145)                                                              |
| `bridgeReady`            | `source.whenReady()` resolved (feature-bridge.ts:113-115)                                                                                                                                                                                       |
| `answerArrives`          | valid `get-feature-support` answer (feature-bridge.ts:116-123,154-156)                                                                                                                                                                          |
| `answerBad`              | unparsable answer / `errcode ≠ 0` / no feature map → undefined → `fillSimulated` (feature-bridge.ts:65-71,157-159)                                                                                                                              |
| `probeTimeout`           | the 5s timer wins the race (feature-bridge.ts:146-153,157-159); also covers `whenReady` never resolving                                                                                                                                         |
| `setOvOpen` / `setOvNav` | `setFeatureOverride` (feature-bridge.ts:102-107): null deletes, otherwise stores; simulated mode re-applies the fill                                                                                                                            |
| `setOverridesAll`        | `setSimulatedFeatureOverrides` (feature-bridge.ts:96-100)                                                                                                                                                                                       |
| `tapOpen`                | `useOpenSession.start` guard chain (useOpenSession.ts:22-28): `opening` guard, `featureSupported('open-session') !== true` → unsupported toast                                                                                                  |
| `openResolves`           | `openSession` result (useOpenSession.ts:30-35): ok → `close-page` (31), else the mapped failure toast (32); `finally` clears `opening` (34). session-bridge is a black box answering one of its five documented outcomes (session-bridge.ts:31) |

`StateMatchesSource` encodes "the state never mixes a stale result or an
override": native mode shows the wire answer or unknown; simulated mode shows
the overrides applied over the wire answer or the all-granted fill — the
behaviour pinned by `feature-bridge.test.ts` (`keeps an override set before
the probe settles`, `keeps an override in memory in native mode`,
`falls back to the local fill …`).

## Bounds and assumptions

- At most 2 `start()` attempts, 2 `weila_init` calls, 3 `weila_login` calls,
  2 kickout events, and (FeatureProbe) 1 open + 1 unsupported toast per run.
  These are action guards bounding the search, not properties.
- `WeilaSession` allows a kickout whenever _any_ core has ever been created
  (`coreEver`), including on a core whose `coreRef` reference was already
  dropped. Only the reference is dropped by the handler (core.ts:109); the
  instance and its socket/handler survive, so late delivery is possible. If
  the SDK closes the socket on kickout, the F3 trace (kick during a retry's
  init) disappears; F2/F4 only need the live core's socket and stand.
- The login-state space is flattened to the eight kinds+reasons the page
  consumes; `audioReady` and the audio controller are out of scope.
- `FeatureProbe` reduces each answer to the `open-session` and `navigate-to`
  booleans (`get-feature-support` behaves identically to `navigate-to`);
  overrides are string-encoded (`'absent' | 'true' | 'false'`) because TLC
  cannot enumerate mixed string/boolean unions.

## What is left out

- Liveness/fairness: no guarantee that `weila_login` or the bridge ever
  settles (the real code has no login timeout — a hung login leaves
  `pending` set forever; the model can reach those stuck states and stop).
- SDK internals: whether `weila_login` rejects on kick, and whether a kicked
  core's socket keeps delivering events, are outside the page code. F2–F4
  are therefore SDK-ordering dependent; F1 is not (pure JS semantics).
- Message text, rendering, `mergeDebugFeatureAnswer` (pure function, covered
  by `debug-feature-support.test.ts`), `setSimulatedFeatureOverrides`'
  debug-simulator callers, and session-bridge's own timeout/classification.

## Run

```sh
pnpm exec tla 'verification/weila-session/WeilaSession.tla.ts' 'verification/weila-session/FeatureProbe.tla.ts' -noTE
```

Exact results (tla-ts 0.0.24, `-noTE`, from the repo root):

| Model                     | States generated | Distinct | Depth | Exit         |
| ------------------------- | ---------------- | -------- | ----- | ------------ |
| WeilaSession (fixed code) | 2641             | 810      | 14    | 0 — no error |
| FeatureProbe              | 12006            | 974      | 9     | 0 — no error |

The faithful model of the code at `2e8bdfa` found F1-F4: `WeilaSession` exited
12 on `PendingReleased` immediately (2 distinct states), and with `-continue`
(455 generated / 144 distinct) also violated `ReadyImpliesCore`,
`KickNotSwallowed` and `FailedInitNoKick`. The fixed model satisfies every
invariant and completes the state graph.

The model found four defects in `weila/core.ts`; the app code now carries the
fixes (detached `.finally` cleanup for `pending`; attempt ids checked at every
in-flight start tail; kickout releases the lock and is ignored while a newer
attempt initializes; a new attempt starts while the old login is pending), and
`core.spec.ts` pins each one.

## Coverage record

Covered files: `apps/website/src/weila/core.ts`,
`apps/website/src/composables/useOpenSession.ts`,
`apps/website/src/bridge/feature-bridge.ts`, plus the open-session result
shape of `apps/website/src/bridge/session-bridge.ts` (black box). Last
confirmed against the production code at commit `2e8bdfa` plus the F1-F4 and
attempt-lifecycle fixes in `weila/core.ts`. Move that commit forward only after confirming the
model still describes the code. Behaviour
tests backing the properties: `apps/website/src/weila/core.spec.ts`
(single-flight, reason mapping, kickout, retry),
`apps/website/src/bridge/feature-bridge.test.ts`,
`apps/website/src/bridge/debug-feature-support.test.ts`.
