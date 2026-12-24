# Webview bridge coalescing model

`WebviewBridge.tla.ts` is a TLA-ts model of `apps/website/src/composables/useWebviewBridge.ts`
at commit `2e8bdfa` (branch `tls-ts-coverage-bug-audit`). TLC enumerates every interleaving of
receive events, timer fires, pagehide flushes, send lines, and the `whenWebviewBridge`
registration/delivery pair inside the stated bounds.

The composable is DOM-bound (`window.dispatchEvent`, `addEventListener`, `document.querySelector`),
so the model is a hand-verified mirror of its control flow instead of a direct import. Every
action below cites the code lines it mirrors. The two debug param mergers
(`bridge/debug-page-params.ts`, `bridge/debug-feature-support.ts`) are read-only from
`mirrored()`'s request path and carry no coalescing state, so they are out of the model
(see "What is not covered").

## What is verified

- **No receive event lost, none double-emitted** (`noArrivalLost`): every fed receive event is
  either shown by its own immediate line, counted into a later merged line, or still held in the
  pending group — exactly one bucket per event, at every state. Test 1–3 of
  `useWebviewBridge.test.ts` pin single cases.
- **Merged lines only carry repeats** (`mergedLinesCarryRepeats`): each merged line covers at
  least one new arrival, so a flush can never emit `repeatCount: 1` (the code guards
  `pendingCount > 1`, useWebviewBridge.ts:29).
- **First mention of a key is its immediate line** (`firstMentionIsImmediate`): a run starts with
  the immediate line, so a merged line is never the first mention of its key (test 1).
- **Flush precedes the next immediate line** (`flushPrecedesNextImmediate`): a different key's
  immediate line is never directly followed by the previous key's merged line, because
  `emitReceive` flushes before emitting the new immediate line inside one synchronous call
  (test 2 pins `merged[1]` before `merged[2]`).
- **Pending group shape** (`pendingGroupSane`): a repeat count above 1 implies a pending event
  and an armed timer, and an armed timer implies a pending repeat group — the timer is armed
  only by the same-key branch (:42–43) and cleared by every flush (:33–36).
- **`whenWebviewBridge` resolves at most once** (`bridgeResolvesOnce`) and exactly when both the
  caller registered and the library delivered (`bridgeConsistent`): `pending ??=` keeps the first
  promise, and the library delivers once (:106–114).
- **The mirrored wrapper attaches only in debug** (`bridgeAttachMatchesDebug`): `wrapped` implies
  `isWebviewDebug()`, `raw` implies not (:109).

## Action to code

| TLA-ts action              | Code                                                                                                  |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `receiveDifferentKey(key)` | `emitReceive` different-key branch, useWebviewBridge.ts:39–51 (flush at :46, new group at :47–50)     |
| `receiveSameKey(key)`      | `emitReceive` same-key branch, useWebviewBridge.ts:41–44                                              |
| `timerFires()`             | `setTimeout(emitPendingMerged, repeatMs)` callback, useWebviewBridge.ts:43 → :28–37                   |
| `pagehide()`               | the pagehide listener, useWebviewBridge.ts:53–57                                                      |
| `sendDebugLine()`          | the `send` wrapper's debug line, useWebviewBridge.ts:59–62 (and the request send line :64–65)         |
| `callWhenWebviewBridge()`  | `whenWebviewBridge()`, useWebviewBridge.ts:106–114 (executor + `onBridgeReady` synchronous fast path) |
| `bridgeDelivers()`         | `@vois/webview-bridge` ready.ts `deliver()` (one-shot, listeners spliced)                             |

Helpers `appendLog` and `flushPending` mirror the emission ordering and `emitPendingMerged`
(useWebviewBridge.ts:28–37). The two keys "A"/"B" stand for the coalescing key
`JSON.stringify([protocol, data])`; only key equality matters, so the abstract keys are exact.

## Bounds and assumptions

- At most 4 receive events per run (`arrivalsBounded` constraint), at most 3 per key, at most
  2 pagehides, at most 2 send lines, log window of 4 emitted lines. These are search bounds,
  not code guards; the receive actions stutter at the caps instead of distorting the count.
- The coalescing key is (protocol, data) equality — the model's two keys are stand-ins for
  `JSON.stringify([protocol, data])`.
- `debugMode` is fixed per run (`isWebviewDebug()` reads the DOM at delivery time; the debug
  script is injected before `main.ts` calls `whenWebviewBridge()`, so it does not change between
  registration and delivery).
- The library's `onBridgeReady` delivers at most once and runs a synchronous fast path when
  already delivered (`@vois/webview-bridge` dist/index.mjs `ready.ts`).

## Teeth

Four mutated variants (run transiently, in the manner of `renew-payment/verify.mjs`) are each
rejected by the intended invariant, all with exit 12:

- pagehide flush removed → `noArrivalLost`
- immediate line emitted before the flush → `flushPrecedesNextImmediate`
- flush `pendingCount > 1` guard removed → `mergedLinesCarryRepeats`
- same-key timer arming removed → `pendingGroupSane`

Coverage probes confirmed the interesting interleavings are reachable (each probe asserted the
opposite and was violated): two merged lines for one key, a pagehide flush of a repeat group, a
send line interleaved between an immediate and its merge, and the debug `wrapped` attach.

## Run

```sh
pnpm exec tla 'verification/webview-bridge/WebviewBridge.tla.ts' -noTE
```

Last confirmed result: 126474 states generated, 36408 distinct states found, 0 states left on
queue, depth 13, exit 0, no error. Mutants: exit 12 each.

## What is not covered

- Liveness: a promise that never resolves when the library never delivers. That is the library's
  documented contract ("Unsupported environments never invoke callback"); the model has no
  fairness assumption to pretend otherwise.
- The request path's param/feature merging (`debug-page-params.ts`, `debug-feature-support.ts`),
  token redaction in the receive replacer, and the `request` error receive line's coalescing
  beyond key identity (the error line feeds the same `emitReceive`, which the model covers as a
  receive event).
- `JSON.stringify` quirks (e.g. `undefined` → `null` making two shapes share a key) and
  `JSON.parse(JSON.stringify(answered))` throwing on a non-JSON-serializable native answer —
  native contract says every answer is a serializable object.
- HMR re-evaluation of the module, multiple mirrored instances (there is exactly one wrapper per
  page because `deliver` runs once), and message content/rendering.

## Coverage record

Covered files: `apps/website/src/composables/useWebviewBridge.ts` (+ its test), with
`bridge/debug-page-params.ts` and `bridge/debug-feature-support.ts` read-only. Last confirmed
against the production code at commit `2e8bdfa`; this change touches tests and
verification only. Move that commit forward only after confirming the model still
describes the code.
