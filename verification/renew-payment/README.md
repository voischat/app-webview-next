# Renewal payment model

`RenewPayment.tla` models `apps/website/src/composables/useWechatRenewPayment.ts` and its
WeChat outcomes. TLC checks every interleaving of taps and async returns up to the stated
bound.

## What is verified

- A second `start()` while creating is ignored, so two orders are never created at once
  (`NoDoubleCreate`).
- A second `payOrder()` or `retry()` while paying is ignored, so one tap cannot start two
  prepay orders (`NoDoublePay`).
- The server confirmation and `onPaid` run only for a paid bridge outcome, exactly once per
  success (`ConfirmOnlyAfterPaid`, `ConfirmNeverExceedsPrepays`).
- The state kinds carry their promised payload: a retryable failure and every paying or
  success state carry an order (`FailedRetryHasOrder`, `PayingHasOrder`, `SuccessHasOrder`).

## Action to code

| TLA+                        | Code                                                      |
| --------------------------- | --------------------------------------------------------- |
| `Start`                     | `start()` guard, `creating`, `createRenewOrder`           |
| `CreateOk`, `CreateRefused` | the `createRenewOrder` try/catch                          |
| `EnterPaying`               | `payOrder()` guard, `paying`, `createWechatAppOrder`      |
| `PrepayFailed`              | the outer `catch`                                         |
| `PayFailed`                 | `outcome.kind === 'failed'`                               |
| `PayUnsupported`            | `unsupported` or `timedOut`                               |
| `PaySucceeded`              | the paid path through `confirmWechatPayment` and `onPaid` |
| `Retry`                     | `retry()` guard                                           |
| `Reset`                     | `reset()` guard                                           |

A command an explicit guard ignores is a stuttering step in TLA+ (`[Next]_vars`), which is
why the model needs no "ignored" action.

## Bound and tool

`Bounded` allows at most two creates and two prepays per run. TLC 1.7.4 enumerates every
reachable state inside that bound: 116 distinct states. TLA+ is the right tool because the
risk is the order of taps and async returns, not a single input value. The fast-check model
test `useWechatRenewPayment.model.test.ts` covers sequential command sequences on the real
code; this spec covers the interleavings.

## Run

```sh
vp run verify:formal
```

The first run installs TLC 1.7.4 and Temurin 25 through mise, so it needs network access. The
gate is not part of `vp run ready` because it needs Java. Run it when
`useWechatRenewPayment.ts` or `classifyWechatPay` in `apps/website/src/utils/bridge/payment-bridge.ts`
changes.

The script also proves the check can fail. It generates two broken variants by removing each
busy guard and requires `NoDoublePay` and `NoDoubleCreate` to reject them.

## What is not covered

No liveness or fairness: a bridge that never answers is outside this model (the real code
handles it with the 120 second deadline). Message text, the `serverConfirmed` distinction
inside a success, rendering, and frozen-JS cold starts are also out of scope.

## Coverage record

Covered files: `apps/website/src/composables/useWechatRenewPayment.ts`, and the outcome
mapping in `apps/website/src/utils/bridge/payment-bridge.ts`. Last confirmed against the
production code at commit `a5a36f6`; this change touches tests and verification only. Move
that commit forward only after confirming the model still describes the code.
