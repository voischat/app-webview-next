# Bridge token model

`BridgeToken.tla.ts` and `BridgeTokenFetch.tla.ts` model the two linked state
machines of the token entry point at commit `2e8bdfa` plus the stale-31 fix in
`apps/website/src/api/client.ts`:

- **BridgeToken** — the single-flight `getAccessToken()` read in
  `apps/website/src/bridge/client.ts`, with the credential session it reads
  (`apps/website/src/auth/index.ts`, written by `selectSession`), the native
  page-params request, the 10s deadline, and the fixed-account login fallback
  configured by `apps/website/src/bridge/index.ts`.
- **BridgeTokenFetch** — the errcode-31 session invalidation in
  `apps/website/src/api/client.ts` racing with account switches and concurrent
  requests. The model found a stale-31 bug at commit `2e8bdfa` (a stale 31
  cleared the newer session) and now mirrors the fixed code, which clears only
  when the session still holds the token the request carried. See
  `.tmp/tla-ts-swarm/bridge-token.md` for the original trace and code mapping.

## Covered files

- `apps/website/src/bridge/client.ts` (whole file: single-flight, native read,
  timeout, credential precedence, login fallback)
- `apps/website/src/bridge/index.ts` (source wiring: dev/debug login gate,
  credential session reader)
- `apps/website/src/api/client.ts` (`weilaFetch`/`weilaUpload` → `buildAuthUrl`
  → `serverFailure` → `invalidateRejectedSession`)
- `apps/website/src/auth/index.ts` (`useCredentialSession`, `selectSession`)

Last confirmed against the production code at commit `2e8bdfa` plus the stale-31 fix (branch
`tls-ts-coverage-bug-audit`); this change touches tests and `verification`
only. Move that commit forward only after confirming the model still describes
the code.

## What is verified

**BridgeToken** (passes — 408 distinct states, exit 0):

- `CredWins` — a settle decision that sees a credential resolves with that
  credential, never with the native or login token. The code consults the
  credential at every decision point (client.ts:81, 83-84, 87-88 and the direct
  path 106-107); docs/engineering/bridge-token-redesign.md:102 and
  bridge/client.test.ts:43-76 pin it. Checker is live: dropping the post-native
  re-read (client.ts:81) makes the invariant fail (exit 12).
- `LoginOnlyAfterNativeFailure` — the fixed-account login runs only after the
  native read failed or timed out; a successful native read never reaches
  login (client.ts:80-81 vs 82-93; client.test.ts:337-350).

Structural properties the phase machine encodes (guarded by construction, so
no invariant is written for them — an invariant that cannot fail proves
nothing):

- One pending read at a time; a caller arriving during a read joins it and
  never starts a second native request (`pending ??=`, client.ts:111; joined
  marks the shared read; client.test.ts:134-156, 352-366).
- After the timer fires, the read only settles or falls back to login: late
  ready and late native answers are no-ops (`active` guard client.ts:35 and
  the cleared timer client.ts:73-74; client.test.ts:257-305).
- The login fallback runs only where `loginConfigured` holds (dev/debug gate,
  index.ts:12; production never enables it, index.test.ts:20-28).

**BridgeTokenFetch** (passes — 1142 distinct states, exit 0):

- `Stale31SparesNewerSession` — an errcode-31 response must not clear a
  session other than the one the request authenticated as. At commit `2e8bdfa`
  the code failed this: `invalidateRejectedSession` (client.ts:52-56) cleared
  whatever session was current at response time and never compared it with the
  token the request carried. The fixed code passes `usedToken` from
  `buildAuthUrl` (client.ts:133-142) through `serverFailure` (client.ts:58-61,
  108, 129) and clears only when `session.value?.token === usedToken`
  (client.ts:55).
- `Respond31MatchesToken` — a matching 31 still clears the session, and a
  mismatched or no-session 31 leaves it alone. The checker is live: removing the
  clear fails this invariant (exit 12), and restoring the unconditional clear
  fails `Stale31SparesNewerSession` (exit 12).
- `ClearClearedSomething` — bookkeeping sanity on the recorded clear.

## Action to code

| BridgeToken action | Code                                                                                                                                        |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `call`             | `getAccessToken` sync credential path and pending start, client.ts:104-115                                                                  |
| `bridgeReady`      | `source.whenReady()` resolution and the request dispatch, client.ts:33-39; no-bridge case 36-38                                             |
| `timeoutFire`      | the `ACCESS_TOKEN_TIMEOUT_MS` timer rejection and the catch it triggers, client.ts:41-43, 82-93 (one synchronous continuation)              |
| `nativeAnswer`     | `native.request('get-page-params', …)` resolution: parse client.ts:45-63, error mapping 46-62 and 65-70, credential re-read client.ts:80-81 |
| `loginResolves`    | `source.login()` resolution, credential re-read client.ts:87-88, outcomes 89-92                                                             |
| `credentialSet`    | `selectSession`, auth/index.ts:12-20, from useAccounts.ts:21/54                                                                             |
| `credentialClear`  | the session dropping to null: invalidateRejectedSession (api/client.ts:52-56) or storage loss                                               |

| BridgeTokenFetch action | Code                                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `beginRequest`          | `buildAuthUrl` → `bridge.getAccessToken()`, client.ts:93/134; sync resolution client.ts:106-107                                   |
| `tokenCaptured`         | the pending read's settle: the credential re-read returns the current session (client.ts:81/83/87) or the native/login token wins |
| `switchTo`              | `selectSession` on account switch, useAccounts.ts:21/54                                                                           |
| `respond`               | the envelope verdict: errcode 0 client.ts:110, non-zero → `serverFailure` 108 → `invalidateRejectedSession` 52-56                 |

## Bounds and assumptions

- Tokens are `'t1' | 't2'` (distinct accounts), plus `'other'` in the fetch
  model for the native/login token that no H5 session knows. Real tokens are
  opaque strings; identity, not shape, is what the properties need.
- The credential session holds no blank token: `selectSession` rejects blanks
  (auth/index.ts:13). A blank token can only reach `session.value` through
  corrupted or legacy sessionStorage; that path is excluded here and pinned by
  bridge/client.test.ts:78-92 (an invalid explicit session never falls back).
- `bridgeUp` is set once: `whenWebviewBridge` caches its promise
  (useWebviewBridge.ts), so later reads pass through it instantly; the model
  starts a read in `answerWait` when it is up.
- BridgeTokenFetch keeps two request lanes (the code allows any number; two
  exhibit every two-party interleaving of the race) and gives every request
  exactly one verdict.
- Actions cover every await boundary of the real code; everything synchronous
  between two awaits stays in one action (the envelope parse runs over the
  already-resolved race value; the credential re-reads are synchronous
  continuations of the settle).
- Credential switches (`switchTo`) may run between any two actions — the real
  event loop allows this, and a Vue watcher flush can land between any two
  macrotasks. The model therefore over-approximates ordering by microtask
  granularity, which is the right direction for safety checking.

## What is left out

- Time as such: `timeoutFire`/`respond` are environment actions enabled while
  a read/request waits, not at exactly 10s/15s. No liveness or fairness claims
  are made (the real code's deadline handling is test-pinned).
- The HTTP layer: non-2xx statuses (client.ts:104, `httpFailure`) and fetch
  timeouts (`TIMEOUT_ERRCODE`, client.ts:71-87) never invalidate the session,
  so they are excluded from the fetch model; response body parse failures and
  `weilaUpload`'s multipart wiring share `serverFailure` verbatim
  (client.ts:129) and add no new ordering.
- `BridgeProtocolError` as a distinct failure source (same outcome as an
  invalid envelope, client.ts:65-70); page-hash changes (captured before the
  wait, client.ts:24, client.test.ts:182-205); `supported()` going false
  mid-session; concurrent login callers inside the SDK's
  `getDebugAccessToken` (it shares its own login, debug/index.mjs:413-419).
- The message text, rendering, and the colada query cache layers above
  `weilaFetch` (`clearQueries` cancels queries but not the raw fetch
  continuation, which is why the stale 31 is reachable at all).

## Run

```sh
pnpm exec tla "verification/bridge-token/BridgeToken.tla.ts" -noTE
pnpm exec tla "verification/bridge-token/BridgeTokenFetch.tla.ts" -noTE
```

Results (tla-ts 0.0.24, `-noTE`):

| Model                                             | Result                                           | Generated | Distinct | Queue | Exit |
| ------------------------------------------------- | ------------------------------------------------ | --------- | -------- | ----- | ---- |
| BridgeToken                                       | pass                                             | 2836      | 408      | 0     | 0    |
| BridgeTokenFetch (2e8bdfa, before the fix)        | invariant violated (`Stale31SparesNewerSession`) | 102       | 43       | 21    | 12   |
| BridgeTokenFetch (fixed code)                     | pass                                             | 7265      | 1142     | 0     | 0    |
| BridgeTokenFetch mutation (clear removed)         | rejected by `Respond31MatchesToken`              | 58        | 32       | 18    | 12   |
| BridgeTokenFetch mutation (unconditional clear)   | rejected by `Stale31SparesNewerSession`          | 102       | 46       | 24    | 12   |
| BridgeToken, mutation (drop client.ts:81 re-read) | rejected by `CredWins`                           | 228       | 113      | 70    | 12   |

## Findings

One bug found and fixed: at `2e8bdfa` a stale errcode-31 response cleared the
newer or different credential session (api/client.ts:52-56 never compared the
cleared session with the token the request carried). The fix threads
`usedToken` through `serverFailure`. Full original trace, code mapping, and
reachability argument in `.tmp/tla-ts-swarm/bridge-token.md`.
