import { useQueryCache } from '@pinia/colada'
import { loginWithCredentials } from '@vois/webview-bridge/debug'
import { useCredentialSession } from '~/auth'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { countryCodeFor } from '~/auth/constants'
import { startWeilaSession } from '~/weila/core'
import type { SavedAccount } from '~/auth/types'

let selectionSeq = 0

export function useAccounts() {
  const { savedCredentials, accounts, sessions, currentKey, rememberAccount, forgetAccount } =
    useAccountRegistry()
  const { session, selectSession } = useCredentialSession()
  const queryCache = useQueryCache()

  async function signIn(account: string, password: string): Promise<void> {
    const countryCode = countryCodeFor(account)
    const seq = ++selectionSeq
    const login = await loginWithCredentials({ account, password, countryCode })
    if (seq !== selectionSeq) return
    const selected = { ...login, account, source: 'credentials' as const }
    const existing = accounts.value.find(
      (saved) =>
        saved.account === account || (login.userId !== undefined && saved.userId === login.userId),
    )
    selectSession(selected)
    rememberAccount(
      {
        key: login.userId === undefined ? `credentials:${account}` : `user:${login.userId}`,
        userId: login.userId,
        account,
        num: existing?.num ?? '',
        nick: existing?.nick ?? '',
        avatar: existing?.avatar ?? '',
        bridge: false,
      },
      selected,
    )
    savedCredentials.value = [
      { account, password, userId: login.userId },
      ...savedCredentials.value.filter((saved) => saved.account !== account),
    ].slice(0, 20)
    clearQueries()
    void startWeilaSession({ account, password, countryCode })
  }

  function clearQueries(): void {
    queryCache.cancelQueries()
    for (const entry of queryCache.getEntries()) queryCache.remove(entry)
  }

  async function selectAccount(account: SavedAccount): Promise<void> {
    const credentials = savedCredentials.value.find((saved) => saved.account === account.account)
    if (credentials) {
      await signIn(credentials.account, credentials.password)
      return
    }
    const cached = sessions.value[account.key]
    if (!cached) throw new Error('登录信息已失效，请重新添加帐号。')
    selectionSeq += 1
    selectSession(cached)
    clearQueries()
  }

  return {
    savedCredentials,
    accounts,
    sessions,
    currentKey,
    session,
    signIn,
    selectAccount,
    forgetAccount,
  }
}
