# Fence editor model

`FenceEditor.tla.ts` models `apps/website/src/composables/useFenceEditor.ts` at commit
`2e8bdfa` plus the fixes this model found (dirty compares the committed centre, Cancel
restores it and is blocked during a mutation, the seeding watch no longer consumes the
one-shot seed on a realtime error, and save/remove cross-guard each other) plus the pieces
of its two callers that gate
its actions: the Save button's `dirty`/`isLoading` disable in
`apps/website/src/components/device/FenceTabContent.vue` and the delete-confirmation modal in
`apps/website/src/components/device/DeviceMapPage.vue`. TLC enumerates every interleaving of
user actions, async outcomes, and device-fix arrivals inside the stated bounds.

The composable is Vue-reactive (`computed`/`watch`/`useQuery`/`useMutation`), so the model
mirrors its state machine by hand instead of importing it — the same approach as the repo's
`RenewPayment` precedent. Vue `watch` callbacks are folded into the actions that change their
sources, because a watch body runs synchronously in the same flush as the change that
triggers it.

## What is verified

Invariants (checked in every state):

- `noDoubleSave` / `noDoubleRemove` — a second save or remove while the mutation is in
  flight is a guard stutter (`save` guards `saveMutation.isLoading` at :250, `removeFence`
  guards `removeMutation.isLoading` at :285), so at most one of each is ever in flight.
- `inflightMeansPayload`, `payloadCenterIsCommittedCenter` — a save in flight carries
  exactly the payload captured at submit, and the committed center cannot move while the
  request is on the wire (`pickCenter` only sets `pending`; nothing else writes `center`
  between the commit at :251-255 and the settle).
- `dirtyIsFalseOnlyWhenFormMatchesStored` — `dirty` (:120-128) is the Save-enable signal
  (`FenceTabContent.vue:86/:96` disables the button on `!dirty`), so it must be true
  whenever the form state that `save()` would submit differs from the stored fence. The
  model compares the code's `dirty` against a spec `dirty` that also compares the committed
  center with the stored center.
- `typeOk` — every state variable stays in its declared domain.

Step properties (`@always`, checked on every step). They are helper functions
combined into one exported `fenceStepProperties`: tla-ts evaluates each exported
`@always` through its JS-semantics step check on every successor, so one export
pays that cost once while all six checks still run. The helpers keep their
names:

- `cancelRestoresStoredFields` — cancel with a stored fence returns `editing` to false and
  restores radius, name, and both error flags (:218-229; test `enters the editor from Edit
  and returns to the stored fence view on Cancel`, `fence.test.ts:842-886`).
- `failedSaveKeepsEditing` — a failed save keeps the editor open and shows the error
  (:273-275).
- `failedRemoveKeepsDialog` — a failed remove keeps the dialog open with its error
  (:291-293; the dialog closes only on success at :288).
- `successfulSaveEchoesStored` — a successful save closes the editor and leaves the stored
  fence equal to the submitted values (:262-272; test `confirms the save with a toast and
  returns to the view state`, `fence.test.ts:1197-1218`).
- `fixCannotStealCommittedCenter` — a device fix that arrives after a pick (`pending`) or a
  saved pick (`picked`) never moves the center (`seedFix` guard :77; test `never lets a late
  fix overwrite a saved pick`, `fence.test.ts:608-630`).
- `availableFixSeedsCenter` — while no fence exists and the user has not picked or saved,
  an available device fix seeds the center (`seedFix` :76-81; tests `shows the
  reverse-geocoded address seeded from the realtime fix` :448-462 and `seeds from the day
  last track point when the realtime route fails` :499-505).

`bounded` (`@constraint`) keeps the search finite; it does not weaken any invariant.

## Action to code

| TLA-ts action            | Code                                                                            |
| ------------------------ | ------------------------------------------------------------------------------- |
| `fenceQueryResolves(ok)` | `useQuery` at :25-31 and the status watch :103-110 (`editing = fence == null`)  |
| `realtimeResolves()`     | `useDeviceRealtimeLocation` fetch success, its `lastFix` watch :27-48           |
| `realtimeFails()`        | the realtime query's error path, `lastFix` watch :37-46                         |
| `fallbackArrives()`      | `getRecentTrackPoint` fallback :21, :39-46                                      |
| `pickCenter(point)`      | :207-212 (map long press; runs during an in-flight save)                        |
| `editFence()`            | :214-216 (Edit button)                                                          |
| `setName(value)`         | the name input's `@input` -> `validateField` (FenceTabContent.vue:69)           |
| `stepRadius(delta)`      | :231-233 (+/- buttons and the range input)                                      |
| `cancelEdit()`           | :218-229 (Cancel button; restores radius/name/errors, never the center)         |
| `save()`                 | :249-276 through `mutateAsync` (:263); entry is atomic (see "Save entry" below) |
| `resolveSave(ok)`        | the mutation settle: success path :269-272 (refetch folded in), failure :274    |
| `askRemoveFence()`       | :278-281 (Delete fence button, rendered only while editing)                     |
| `dismissDialog()`        | DeviceMapPage.vue:657 (`:dismissible` off while the remove is loading)          |
| `removeFence()`          | :283-285 guards + `mutateAsync` (:287), Confirm button in the dialog            |
| `resolveRemove(ok)`      | the mutation settle: success :288-289 (refetch folded in), failure :292         |

Seeding is not an action: `runSeedWatch()` mirrors the watch at :83-101 and runs inside
`fenceQueryResolves`, `realtimeResolves`, `realtimeFails`, and `fallbackArrives`.

## Save entry is one atomic step

In the real code the only `await`s between the `isLoading` guard (:250) and `mutateAsync`
(:263) are microtask hops (`safeParseAsync` over a sync valibot schema,
`useFormValidation.validate`'s promise, colada's `onMutate` awaits), and a real user click
is a macrotask that cannot run between the microtasks of one task. So no user action can
interleave inside the validating window, and the model treats guard-check -> commit ->
validate -> mutate-start as one step. A future schema with a genuinely async refinement
(macro-task await) would open that window again; this model would then need a split
`beginSave`. colada sets `asyncStatus` synchronously inside `mutateAsync`
(`entry.asyncStatus.value = "loading"` before the first `await`), so once `mutateAsync` is
called the guard blocks any further save.

## Bounds and assumptions

- One device per run (`deviceId` fixed non-null); the cross-device reset path
  (`seededDeviceId` vs a changed route param) is out of scope — see "Left out".
- `hasFence` starts at both `true` and `false` (a `let` without a value). `storedCenter` is
  fixed at `0` and `storedName` at `"a"`: every property compares local state against the
  stored values, so a second representative adds no coverage.
- `Point` has two representatives (`0`, `1`). The device fix is always `0`; the picked
  point is always `1` (the point different from the stored center). No property depends on
  a point's identity beyond "same as stored" vs "different".
- `Radius` is `200 | 300 | 400` and `stepRadius` steps by 100 instead of the UI's 50: no
  property compares a specific radius, and both clamp boundaries are still exercised. The
  real slider range is `MIN_RADIUS=200 .. MAX_RADIUS=1000`; the model covers the lower band
  with identical clamp logic.
- `Name` is `""` (invalid: the schema requires a non-empty name) and `"a"` (valid). The
  schema's other rules (max length, single line) cannot fire in a one-character domain, and
  `name.trim()` is the identity in this domain.
- At most one save start and one remove start per run (`@constraint`). The busy guards are
  modeled inside the actions, so a second start while in flight is a guard stutter;
  `noDoubleSave`/`noDoubleRemove` hold by construction and are stated as documentation of
  the modeled guards.
- The fence query resolves at most once per phase: `loading -> success` or `loading ->
  error`, and `error -> success` on retry. Refetches that keep `status === "success"` do
  not fire the editing watch (colada keeps the settled status on refetch, verified in the
  vendored `@pinia/colada` `fetch`), so the model folds the post-save/post-remove
  `invalidateQueries` refetch into the mutation's settle.
- The realtime query (`poll: false` on the fence page) runs once: it resolves with a fix or
  fails once; the fallback track point arrives at most once per error episode. There is no
  realtime retry in the UI.

## What is left out

- Rendering, addresses (`showAddress`/`reverseGeocode`), `fitNonce` map fitting, i18n
  strings, and toasts (events without editor state).
- The page's own writes to `editor.editing` (`openFenceView`, the fence-entry watch, and
  `confirmAddFence` in DeviceMapPage.vue) and the "add fence" rail flow; they set `editing`
  like `editFence`/`cancelEdit` do.
- Route changes and the cross-device reset path (a changed `deviceId` re-arms seeding but
  leaves `center`/`radius`/`name`/`picked`/`pending` until the new seed — navigating to
  another device always unmounts the page in this app's routes, so the state dies with the
  component).
- Server-side ordering when a save and a remove race; the cross-guard now prevents the
  concurrent flight, and the model folds each refetch into its own mutation settle.
- Liveness: nothing forces a save to settle or a user to act.

## Coverage record

Covered files: `apps/website/src/composables/useFenceEditor.ts` and the gating lines in
`FenceTabContent.vue` / `DeviceMapPage.vue`, at commit `2e8bdfa` plus the fixes above.
Move that commit forward only after confirming the model still describes the code.

## Run

```sh
pnpm exec tla "verification/fence-editor/FenceEditor.tla.ts" -noTE
```

Result (tla-ts 0.0.24, macOS arm64, 2026-12-25): exit 0,
239,825 states generated, **22,696 distinct states**, depth 19, 0 states left on queue,
about 1 minute (63s standalone, 66s in the parallel suite). Every property holds.

At commit `2e8bdfa` the same model exited 13: `dirtyIsFalseOnlyWhenFormMatchesStored`
(874 witnesses) and `availableFixSeedsCenter` (18 witnesses) were violated; the other
properties held in all 17,482 distinct states.

## Findings

See `.tmp/tla-ts-swarm/fence-editor.md` for the full report with traces, reachability
arguments, and suggested fixes:

1. `dirtyIsFalseOnlyWhenFormMatchesStored` — `dirty` never compared the committed center
   against the stored fence, so a center committed by a failed save read as "not dirty":
   the Save button was disabled while the editor showed an unsaved location, and `cancelEdit`
   did not restore the center either. Fixed in `useFenceEditor.ts` and pinned by the
   fence tests.
2. `availableFixSeedsCenter` — the seeding watch's realtime-error branch consumed the
   one-shot seed without seeding, so a fallback track point that arrived after the mark
   never seeded the center on a device without a fence. Fixed by dropping that branch.
3. A save and a remove could be in flight together; save/remove now cross-guard each
   other, and Delete fence and Cancel are disabled while a save is in flight.
