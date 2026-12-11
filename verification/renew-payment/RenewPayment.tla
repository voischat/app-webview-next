--------------------------- MODULE RenewPayment ---------------------------
(***************************************************************************)
(* A model of apps/website/src/composables/useWechatRenewPayment.ts.        *)
(* The composable flips its state synchronously before the first await, so  *)
(* a command issued while creating or paying is ignored. This model keeps   *)
(* those guards explicit and lets TLC search every interleaving of taps and *)
(* async returns. A command the guards ignore is a stuttering step.         *)
(***************************************************************************)
EXTENDS Naturals

VARIABLES
  phase,          \* RenewPaymentState.kind
  hasOrder,
  canRetry,
  createStarted,  \* start() calls that entered creating
  createFinished, \* create outcomes that left creating
  prepayCalls,    \* createWechatAppOrder calls
  confirmCalls,   \* confirmWechatPayment calls
  paidNotified,   \* onPaid calls
  payStarted,     \* payOrder/retry calls that entered paying
  payFinished     \* pay outcomes that left paying

Phases == {"idle", "creating", "confirming", "paying", "success", "failed"}
Busy == {"creating", "paying"}
vars == <<phase, hasOrder, canRetry, createStarted, createFinished,
          prepayCalls, confirmCalls, paidNotified, payStarted, payFinished>>

Init ==
  /\ phase = "idle"
  /\ hasOrder = FALSE
  /\ canRetry = FALSE
  /\ createStarted = 0
  /\ createFinished = 0
  /\ prepayCalls = 0
  /\ confirmCalls = 0
  /\ paidNotified = 0
  /\ payStarted = 0
  /\ payFinished = 0

Start ==
  /\ phase \notin Busy
  /\ phase' = "creating"
  /\ createStarted' = createStarted + 1
  /\ UNCHANGED <<hasOrder, canRetry, createFinished, prepayCalls,
                 confirmCalls, paidNotified, payStarted, payFinished>>

CreateOk ==
  /\ phase = "creating"
  /\ phase' = "confirming"
  /\ hasOrder' = TRUE
  /\ createFinished' = createFinished + 1
  /\ UNCHANGED <<canRetry, createStarted, prepayCalls, confirmCalls, paidNotified,
                 payStarted, payFinished>>

CreateRefused ==
  /\ phase = "creating"
  /\ phase' = "failed"
  /\ hasOrder' = FALSE
  /\ canRetry' = FALSE
  /\ createFinished' = createFinished + 1
  /\ UNCHANGED <<prepayCalls, confirmCalls, paidNotified, payStarted, payFinished,
                 createStarted>>

EnterPaying ==
  /\ phase \notin Busy
  /\ phase' = "paying"
  /\ hasOrder' = TRUE
  /\ prepayCalls' = prepayCalls + 1
  /\ payStarted' = payStarted + 1
  /\ UNCHANGED <<canRetry, createStarted, createFinished, confirmCalls,
                 paidNotified, payFinished>>

PrepayFailed ==
  /\ phase = "paying"
  /\ phase' = "failed"
  /\ canRetry' = TRUE
  /\ payFinished' = payFinished + 1
  /\ UNCHANGED <<hasOrder, createStarted, createFinished, prepayCalls,
                 confirmCalls, paidNotified, payStarted>>

PayFailed ==
  /\ phase = "paying"
  /\ phase' = "failed"
  /\ canRetry' = TRUE
  /\ payFinished' = payFinished + 1
  /\ UNCHANGED <<hasOrder, createStarted, createFinished, prepayCalls,
                 confirmCalls, paidNotified, payStarted>>

PayUnsupported ==
  /\ phase = "paying"
  /\ phase' = "failed"
  /\ canRetry' = FALSE
  /\ payFinished' = payFinished + 1
  /\ UNCHANGED <<hasOrder, createStarted, createFinished, prepayCalls,
                 confirmCalls, paidNotified, payStarted>>

PaySucceeded ==
  /\ phase = "paying"
  /\ phase' = "success"
  /\ canRetry' = FALSE
  /\ payFinished' = payFinished + 1
  /\ confirmCalls' = confirmCalls + 1
  /\ paidNotified' = paidNotified + 1
  /\ UNCHANGED <<hasOrder, createStarted, createFinished, prepayCalls, payStarted>>

Retry ==
  /\ phase = "failed"
  /\ hasOrder
  /\ canRetry
  /\ phase' = "paying"
  /\ prepayCalls' = prepayCalls + 1
  /\ payStarted' = payStarted + 1
  /\ UNCHANGED <<hasOrder, canRetry, createStarted, createFinished,
                 confirmCalls, paidNotified, payFinished>>

Reset ==
  /\ phase \notin Busy
  /\ phase' = "idle"
  /\ hasOrder' = FALSE
  /\ canRetry' = FALSE
  /\ UNCHANGED <<createStarted, createFinished, prepayCalls, confirmCalls,
                 paidNotified, payStarted, payFinished>>

Next ==
  \/ Start
  \/ CreateOk
  \/ CreateRefused
  \/ EnterPaying
  \/ PrepayFailed
  \/ PayFailed
  \/ PayUnsupported
  \/ PaySucceeded
  \/ Retry
  \/ Reset

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ phase \in Phases
  /\ hasOrder \in BOOLEAN
  /\ canRetry \in BOOLEAN
  /\ \A counter \in {createStarted, createFinished, prepayCalls, confirmCalls,
                     paidNotified, payStarted, payFinished} : counter \in Nat

\* Two busy guards: at most one create and one pay may be in flight.
NoDoubleCreate == createStarted <= createFinished + 1
NoDoublePay == payStarted <= payFinished + 1

\* A payment is confirmed with the server and announced to the page only
\* after the bridge reported a paid outcome, once per success.
ConfirmOnlyAfterPaid == confirmCalls = paidNotified
ConfirmNeverExceedsPrepays == confirmCalls <= prepayCalls

\* The state kinds keep their promised payload.
FailedRetryHasOrder == (phase = "failed" /\ canRetry) => hasOrder
PayingHasOrder == phase = "paying" => hasOrder
SuccessHasOrder == phase = "success" => hasOrder

\* Bounds the reachable state space for TLC: at most two attempts per run.
Bounded ==
  /\ createStarted <= 2
  /\ prepayCalls <= 2

=============================================================================
