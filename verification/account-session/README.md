# Account/session model

`AccountSession.tla.ts` models the H5 account/session slice of `apps/website` at commit
`2e8bdfa` plus the fixes this model found (token-aware errcode-31 invalidation, a sign-in
selection ticket, and cached selection advancing the ticket):

- `apps/website/src/auth/index.ts` — `useCredentialSession` (`selectSession`)
- `apps/website/src/composables/useAccounts.ts` — `signIn`, `selectAccount`, `clearQueries`
- `apps/website/src/composables/useAccountRegistry.ts` — `rememberAccount`, `currentKey`, `accounts`
- `apps/website/src/composables/useAccountProfile.ts` — the profile query and `applyProfileResult`
- `apps/website/src/api/client.ts` — `invalidateRejectedSession` (the errcode-31 session expiry), because the expiry contract belongs to this slice's session state

`AccountMerge.tla.ts` checks `apps/website/src/auth/accounts.ts` (`mergeAccount`) as a
separate pure-function model, driven over the real implementation (imported from the repo),
including the fix for the userId-less re-login overwrite.

TLC (tla-ts 0.0.24) explores every interleaving of logins, account switches, profile-query
round trips and errcode-31 expiries inside the stated bound.

## What is verified (holds over the full space)

Checked in the pass-variant run over 496,725 generated / 104,048 distinct states, 0 left on
queue, exit 0:

- **`registryConsistent`** — after every session-setting step the registry holds a login for
  the session's key (`user:${id}` / `credentials:${account}`): signIn remembers before/with
  the selection (`useAccounts.ts:22-33`), selectAccount reads the session out of the map
  (`useAccounts.ts:52-54`), applyProfileResult remembers under the profile key before filling
  (`useAccountProfile.ts:28-39`).
- **`bridgeFallbackConsistent`** — `bridgeAccountKey` is only written together with the
  matching `sessions` entry (`useAccountRegistry.ts:54-55`), so the fallback key the
  `currentKey` computed (`useAccountRegistry.ts:34-38`) returns always resolves.
- **`sessionMatchesLastSelection`** — the session is the last completed account selection,
  unless an errcode-31 expiry followed it (client.test.ts:78-93).
- **`noStaleProfileApply`** — a profile result never lands on the account of a session it was
  not captured for: `applyProfileResult`'s object-identity guard (`useAccountProfile.ts:25`)
  is complete for every modeled interleaving.

`AccountMerge.tla.ts` (pass variant, 91 generated / 18 distinct states, 0 left on queue,
exit 0): merged entry leads the list with the incoming's key (`@always mergedFirst`), no
duplicate keys (`keysUnique`), no duplicate account rows (`acctsUnique`), the bridge flag
survives a merge (`bridgeFlagSurvives`, cf. accounts.test.ts:14-21).

## Findings (all three were fixed in app code)

- **`noStaleInvalidation`** — a stale errcode 31 cleared a session it did not belong to.
  Counterexample: `beginLogin("a1")` → `resolveLogin(0,"okKnown")` →
  `expireSession("stale")`: the fresh session was nulled by a 31 that belongs to another
  request. Fixed: `invalidateRejectedSession(errcode, usedToken)` clears only when
  `session.value?.token === usedToken` (`api/client.ts:52-56`).
- **`noLateWinner`** — with two concurrent sign-ins, the one initiated earlier won if it
  completed later. Counterexample: `beginLogin` ×2 → `resolveLogin(1,"okKnown")` →
  `resolveLogin(0,"okKnown")`. Fixed: a module-level `selectionSeq` ticket in
  `useAccounts.ts`; `signIn` applies its tail only when still latest, and a cached
  `selectAccount` bumps the ticket.
- **`knownUserIdStaysKnown`** (merge model) — a userId-less re-login wiped the known
  `userId` of the merged entry. Counterexample: `remember(uid=1, acct=a1)` →
  `remember(uid=0, acct=a1)`. Fixed: `mergeAccount` keeps `account.userId ?? saved.userId`.

The fixed models satisfy every invariant and complete the state graph; the original
baseline models exited 12 on the traces above.

## Action to code

| TLA-ts action                        | Code                                                                                                                                                                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `beginLogin`                         | `signIn()` start `useAccounts.ts:13-15` / `selectAccount()` credentials branch `useAccounts.ts:47-50`                                                                                                                                                                       |
| `resolveLogin(okKnown, okUnknown)`   | the `loginWithCredentials` response and signIn's whole synchronous tail: `selectSession` `useAccounts.ts:21`, `rememberAccount` `useAccounts.ts:22-33` + `useAccountRegistry.ts:52-56`, `savedCredentials` `useAccounts.ts:34-37`, `clearQueries` `useAccounts.ts:38,41-44` |
| `resolveLogin(fail)`                 | the throw path — `signIn`'s tail is skipped, no state change (`login.vue:73-74` catches)                                                                                                                                                                                    |
| `selectAccountCached(key)`           | `selectAccount` cached branch `useAccounts.ts:52-55`; the current-row guard mirrors `SavedLoginAccounts.vue:17`                                                                                                                                                             |
| `selectAccountCred`                  | `selectAccount` credentials branch start `useAccounts.ts:47-50`                                                                                                                                                                                                             |
| `beginProfileQuery`                  | the colada fetch start, capturing `selected = session.value` `useAccountProfile.ts:48`                                                                                                                                                                                      |
| `resolveProfileQuery(ok1, ok3, err)` | `getAccountProfile` and the mismatch throw `useAccountProfile.ts:49-54`                                                                                                                                                                                                     |
| `applyProfile`                       | the watch callback `useAccountProfile.ts:58-64` → `applyProfileResult` `useAccountProfile.ts:21-40` (identity guard `:25`, `rememberAccount` `:28-36`, userId fill `:37-39`)                                                                                                |
| `expireSession(kind)`                | `invalidateRejectedSession` `api/client.ts:52-56` on errcode 31 (`client.ts:58-61`); `kind` distinguishes whose token the 31 rejected                                                                                                                                       |

## Bounds and assumptions

- **Object identity via fresh token ids.** Every session/login object the code allocates gets
  a fresh `tok`; session values are records `{ tok, who, src }`. Record equality on a unique
  tok is exactly the reference equality `applyProfileResult.ts:25` compares. `tok = 0` is the
  null-session sentinel (the other fields are canonical then).
- **One credential account + the device account** (`a1`→user 1, bridge→user 3). A second
  credential account only adds symmetric copies of each state; all properties are about the
  session/registry/apply machinery, not the login name.
- **At most 2 concurrent logins** (the two components that call signIn are on different
  routes; the model never sees three at once), **at most 4 new session objects** per run
  (two login responses + a bridge apply + a userId fill) — `beginSlot` and `applyProfile`
  return without acting at the bound, as documented model bounds like `RenewPayment`'s
  `Bounded`.
- **The 31's owner is a parameter**, not derived from tracked requests: `kind = 'stale'`
  means the response belongs to a request that used another session's token. This is
  reachable in the real code because query functions ignore colada's abort signal
  (`useAccountProfile.ts:46-56` passes no signal into `weilaFetch`, which makes its own
  controller, `client.ts:71-87`), and calls outside colada are never cancelled at all.
- **`resolveProfileQuery`'s outcome respects the server identity mapping** (a1's profile is
  user 1, the device account's is user 3) — an environment fact encoded in the action domains, not a
  code guard.
- **`selectAccountCached`'s current-row guard** mirrors the only caller
  (`SavedLoginAccounts.vue:17`); the composable itself has no such guard.

## What is left out

- A second credential login account (symmetric), more than two concurrent logins, more than
  four session objects per run.
- The colada cache contents: a cancelled result is modeled as unappliable, but the cached
  resurface path (a key returning to an entry that still holds a ≤5 s old result) is out —
  it can briefly re-apply a same-account result, which the identity guard already scopes to
  the same session object.
- Vue scheduler details: the watcher is an explicit `applyProfile` action that reads the
  session at fire time, which is what the identity check compares.
- Storage persistence differences (`vois-accounts` in localStorage vs the session maps in
  sessionStorage) and reload restore.
- `useAccountId.ts` (`parseAccountId`, `createAccountIdState`): not modeled — tla-ts's
  string bound (`""`, `"a"`, `"b"`) cannot represent the interesting inputs (`'441'`,
  `'0'`, `'-1'`, `'9007199254740992'`), and the pure derivation has no async/concurrency
  surface; `useAccountId.test.ts:14-25` covers the input space directly.
- `selectSession`'s blank-token throw (`auth/index.ts:13`) — tokens are always non-empty in
  the modeled paths.
- The 20-entry cap on `savedCredentials` (`useAccounts.ts:37`) is unreachable inside the
  bounds.
- Message text, rendering, and the debug fixed-account fallback inside `getAccessToken`.

## Run

```sh
pnpm exec tla "verification/account-session/AccountSession.tla.ts" -noTE
pnpm exec tla "verification/account-session/AccountMerge.tla.ts" -noTE
```

Run from the repo root. Exit codes: 0 pass, 12 violation.

| Model                       | Result | Generated | Distinct | Depth |
| --------------------------- | ------ | --------: | -------: | ----: |
| AccountSession (fixed code) | exit 0 |   422,566 |   95,790 |    19 |
| AccountMerge (fixed code)   | exit 0 |        81 |       16 |     5 |

At commit `2e8bdfa` the same models failed: `AccountSession` exited 12 on
`noStaleInvalidation` (41/34 states, depth 4); a probe with that invariant
removed exited 12 on `noLateWinner` (103/71, depth 5); `AccountMerge` exited 12
on `knownUserIdStaysKnown` (22/11, depth 3).

## Coverage record

Covered files: the ones listed at the top, at commit `2e8bdfa` plus the fixes in
`api/client.ts`, `useAccounts.ts` and `auth/accounts.ts`. Move that commit forward only
after confirming the model still describes the code.
