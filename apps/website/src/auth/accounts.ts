import type { SavedAccount } from './types'

export function mergeAccount(accounts: SavedAccount[], incoming: SavedAccount): SavedAccount[] {
  const matches = accounts.filter(
    (saved) =>
      saved.key === incoming.key ||
      (incoming.account !== undefined && saved.account === incoming.account),
  )
  const merged = matches.reduce(
    (account, saved) => ({
      ...saved,
      ...account,
      userId: account.userId ?? saved.userId,
      account: account.account ?? saved.account,
      bridge: account.bridge || saved.bridge,
    }),
    incoming,
  )
  return [merged, ...accounts.filter((saved) => !matches.includes(saved))]
}
