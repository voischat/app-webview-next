# Page-params and page-back model

Two TLA-ts models in this folder, both checked with `tla` 0.0.24 (TLC2 0.0.24
rev tla-ts) against the production code at commit `2e8bdfa` plus the page-back
session URL fix:

- `PageParams.tla.ts` — `apps/website/src/composables/usePageParams.ts`
  (`createPageParamsStore`, commit 2e8bdfa). Checks every interleaving of
  observes, reloads, microtask batches and fetch settles.
- `PageBack.tla.ts` — `apps/website/src/composables/usePageBack.ts` (commit
  2e8bdfa plus the session URL fix): `markSessionStart`'s sessionStorage
  carry-over and `goBack`'s depth rules inside one browser tab that may host
  two H5 documents. The model found the stale `sessionStart` across same-tab
  document loads below; the fixed code stores the route path (pathname plus
  hash path, query params stripped) beside the start and refreshes it on every
  router navigation (`main.ts` `afterEach`).

`useNavigationContext.ts` (same commit) has no model: its two pure functions
(`readH5Context`, `mergeH5Context`) are exhaustive over the small valibot
schemas and unit-tested (`useNavigationContext.test.ts`); its only stateful
part is a one-shot `afterEach` subscription, and the one cross-composable
question it raises (does `...withContext()` on `router.push` keep the
`back`/`position` fields that `historyDepth` needs?) was answered by reading
vue-router v5's `push`: the custom state is merged after
`buildState(...)` and `{ position: currentState.position + 1 }`, so it cannot
clobber them (`vue-router/dist/vue-router.cjs:1038`).

## PageParams

### What is verified

- `params`/`status`/`error` always belong to the observed page
  (`paramsBelongToObservedPage`): params are only written by a read whose
  generation and page were current, and a page change clears them before
  `observedPage` moves. This is the store's contract — the tests pin it with
  "loads the new page without waiting for the previous page to answer" and
  "clears the old page and drops its late answer" (`usePageParams.test.ts:151`,
  `:272`).
- `ready` implies an observed page and no error, `error` implies a reason
  (`readyHasPage`, `errorSetOnlyWhenFailed`, `readyClearsError`) — the
  status/error slots agree because every ok path clears the error and every
  failure path sets one (`usePageParams.ts:185-196`).
- Control-flow facts the code implies: an in-flight read still matches the
  current generation/page (`inFlightMatchesPending`), a queued microtask never
  overlaps an in-flight read (`batchedNotInFlight`), a pending rerun implies a
  read is in flight (`rerunNeedsInFlight`), and idle waiters only exist for an
  observed page (`waitersNeedPage`).
- Reload resolves only after a fresh read (`reloadResolvesAfterFreshRead`,
  `@always`): a waiter is cleared only by `resolveIdle` inside a `finally`
  whose read was current, and any read current after a waiter push began after
  that push (every push is preceded by `retirePendingRead` and followed by
  `schedule`). The test "retires a pending read when reload starts a new
  generation" (`usePageParams.test.ts:251`) pins one instance of this.

### Action to code

| Action                                                                   | Code (usePageParams.ts)                                                                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `observe`                                                                | `observe` guard, page-change reset, name loop, `schedule` (`:136-153`)                                                                |
| `microtask`                                                              | the queued `queueMicrotask` callback (`:168-171`) plus `start()` up to its first await (`:174-181`)                                   |
| `fetchResolves`                                                          | `start()`'s continuation after `await fetchPageParams` (`:182-207`): `isCurrent`, apply/catch, `finally` with rerun and `resolveIdle` |
| `reload`                                                                 | `reload` (`:226-232`)                                                                                                                 |
| `retirePendingRead`, `schedule`, `beginRead`, `isCurrent`, `resolveIdle` | unexported helpers of the same names (`:155-172`, `:174-181`, `:210-224`)                                                             |

`fetchPageParams` itself (`:59-89`) is abstracted into the `fetchResolves`
outcome kinds `ok`/`invalid`/`native`/`unavailable`/`timeout`, which are
exactly the five exits that code can take.

### Bounds and assumptions

- Pages: `'a' | 'b'`. The `names` argument collapses to one `extra` boolean
  (BASE names `theme`/`lang` are always added; extra names only matter through
  the `requested` slot and the changed/refetch decision). The order of
  requested names in the sent request is not modeled; the "asks for the named
  fields plus the shell names" and "batches same-tick observes" tests cover it.
- Native answer values: present (`'v'`) or absent per `theme`/`lang` key.
  Native answers carrying keys nobody requested (test `:58-80` shows
  `access-token`) are not modeled; they only add params entries and do not
  change the store's control flow.
- `fetchGeneration` ≤ 6 and `reloadWaiters` ≤ 2 via the `@constraint bounded`
  tag — a documented search bound (at most three read cycles), not a claim
  about the code.
- Each `fetchResolves` call is allowed at any moment while a read is in
  flight, earlier than a real answer could arrive — a deliberate
  over-approximation in the safe direction for safety properties.

### What is left out

- The `supported()` check at fetch time (`:65`) — the store model always has a
  supported source; the flip-between-fetches behavior is unit-tested
  (`usePageParams.test.ts:82-100`).
- The timeout race internals (`withTimeout`, `:100-112`) and `whenReady`
  semantics — collapsed into the outcome kinds; "rejects with timeout when
  native never answers" and "rejects with unavailable…" cover them.
- The shell writes `nativeTheme`/`nativeLang` on a successful read
  (`:188-189`) and the `login-id` overlay in the `usePageParams` computed
  (`:259-265`); no invariant reads them.
- The same-page `fullPath` watcher (`startSamePageRefresh`, `:274-287`): the
  model lets `reload` run at any time, which is a superset of the reloads the
  watcher and page retry buttons can trigger.
- Vue reactivity itself: `shallowRef`s are plain variables.

### Run and result

```sh
pnpm exec tla "verification/page-params/PageBack.tla.ts" -noTE
```

Exit 0: `234 states generated, 57 distinct states found, 0 states left on queue.`
Both `screenStaysInOwnSession` and `reloadsKeepSession` hold, and the depth
invariants still hold.

The model found the original bug at `2e8bdfa`: `sessionStart = stored ?? pos`
reused the previous document's stored start after `hostReusesTab`. The
counterexample was 6 steps: document 1 boots at index 0 (`stored = 0`), a second
H5 document opens in the same tab (index 1), it boots with the stale start 0,
pushes one page (index 2), and `goBack(2)` computes depth 2 and lands on index
0 inside document 1's history. Scratch mutations confirm the fixed invariants
still have teeth:

- drop the URL comparison (old carry) — exit 12, `reloadsKeepSession` violated;
- drop the `router.afterEach` URL refresh (`storedUrl = url` on `routerPush`) —
  exit 12, `reloadsKeepSession` violated on a deep reload.

The unit tests `usePageBack.session.test.ts` pin both behaviors: reload of a
deep entry keeps depth 2, and a second document loaded into the same tab at a
different URL starts from its own entry and pops only 1.

## Coverage record

Covered files: `apps/website/src/composables/usePageParams.ts`,
`apps/website/src/composables/usePageBack.ts`, the `rememberSessionLocation`
call in `apps/website/src/main.ts`, and the vue-router v5 push state-building
read for the `withContext` question. Last confirmed at `2e8bdfa` plus the
page-back session URL fix. Move that commit forward only after confirming the
models still describe the code.
