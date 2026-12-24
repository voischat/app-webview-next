// AccountMerge.tla.ts — a model of auth/accounts.ts mergeAccount at commit
// 2e8bdfa plus the fix for finding 3 (keep a matched entry's known userId when
// the incoming login omits it), driven over the real implementation (imported
// below).
//
// The registry folds savedCredentials-derived legacy accounts and remembered
// profiles through mergeAccount (useAccountRegistry.ts:39-50). This model
// checks the merge's own list properties under every incoming order.
//
// One account universe is enough: two login accounts cannot share a login
// name, so cross-account entries never match. For one account the distinct
// entries are bounded by 2 (a user-key entry and a legacy credentials-key
// entry, which collapse on the next matching incoming), inside tla-ts's
// array bound of 3.
//
// Encoding: SavedAccount { userId, account, key } is compressed to
// { uid, acct, key } with 0 meaning undefined/absent. The key is kept
// explicitly because the fixed merge can produce { key: 'credentials:a1',
// userId: 1 } (the incoming key with the matched entry's userId restored).

import { mergeAccount } from "../../apps/website/src/auth/accounts.ts";
import type { SavedAccount } from "../../apps/website/src/auth/types.ts";

type Key = "" | "user:1" | "credentials:a1";
type Entry = { uid: 0 | 1; acct: 0 | 1; bridge: boolean; key: Key };

let list: Entry[] = [];

// the last incoming, to check that the merged entry is first
let lastKey: Key = "";
let hasIncoming = false;

// sticky violation flags
let badWipe = false;
let badFlagLoss = false;

const toSaved = (e: Entry): SavedAccount => ({
  key: e.key === "" ? "credentials:" : e.key,
  userId: e.uid === 0 ? undefined : e.uid,
  account: e.acct === 0 ? undefined : "a1",
  num: "",
  nick: "",
  avatar: "",
  bridge: e.bridge,
});

const incomingEntry = (inc: { uid: 0 | 1; acct: 0 | 1; bridge: boolean }): Entry => ({
  ...inc,
  key: inc.uid === 1 ? "user:1" : inc.acct === 1 ? "credentials:a1" : "",
});

// rememberAccount's merge step (useAccountRegistry.ts:53), fed by signIn
// (useAccounts.ts:22-33) or applyProfileResult (useAccountProfile.ts:28-36).
// The environment mapping (account a1's user id is 1, a bridge profile always
// carries a userId) prunes impossible incoming shapes.
export const remember = (inc: { uid: 0 | 1; acct: 0 | 1; bridge: boolean }) => {
  if (inc.uid === 0 && inc.acct === 0) return; // a credential signIn always names the account
  if (inc.uid === 1 && inc.acct === 0 && !inc.bridge) {
    // a credential signIn/apply with account a1 either knows the id (1) or not
    // (uid 0); uid 1 with no account is the bridge profile shape
    return;
  }
  const entry = incomingEntry(inc);
  const matches = list.filter(
    (saved) => saved.key === entry.key || (inc.acct !== 0 && saved.acct === inc.acct),
  );
  const knownBefore = inc.uid === 0 && matches.some((m) => m.uid === 1);
  const mergedFlagLoss = matches.some((m) => m.bridge) === true && inc.bridge === false;
  list = mergeAccount(list.map(toSaved), toSaved(entry)).map((s) => ({
    uid: s.userId === undefined ? 0 : 1,
    acct: s.account === undefined ? 0 : 1,
    bridge: s.bridge,
    key: s.key === "user:1" || s.key === "credentials:a1" ? s.key : "",
  }));
  // fixed mergeAccount keeps the known userId of a matched entry when the
  // incoming login omitted it; detect any wipe in the merged result
  if (knownBefore && list[0]?.uid !== 1) badWipe = true;
  if (mergedFlagLoss && list[0]?.bridge !== true) badFlagLoss = true;
  lastKey = entry.key;
  hasIncoming = true;
};

// the merged entry is first in the list with the incoming's key (mergeAccount
// returns [merged, ...unmatched], and the registry folds profiles so the newest
// remembered account leads the rendered list — SavedLoginAccounts.vue:35)
/** @always */
export const mergedFirst = (before: { list: Entry[]; hasIncoming: boolean }) =>
  !hasIncoming || (list.length > 0 && list[0].key === lastKey);

// no two entries share a key: a merge replaces all matches with one entry
export const keysUnique = () => {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].key !== "" && list[i].key === list[j].key) return false;
    }
  }
  return true;
};

// no two entries name the same account: matching by account collapses them
export const acctsUnique = () => {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].acct !== 0 && list[i].acct === list[j].acct) return false;
    }
  }
  return true;
};

// a userId once known for the account stays known: signIn's `existing` lookup
// (useAccounts.ts:17-20) and the user-key derivation both depend on it
export const knownUserIdStaysKnown = () => !badWipe;

// the bridge flag survives a merge (accounts.test.ts:14-21)
export const bridgeFlagSurvives = () => !badFlagLoss;
