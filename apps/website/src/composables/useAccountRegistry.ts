import { computed } from 'vue'
import { createGlobalState, useSessionStorage, useStorage } from '@vueuse/core'
import { useCredentialSession } from '~/auth'
import { mergeAccount } from '~/auth/accounts'
import {
  ACCOUNT_SESSIONS_KEY,
  BRIDGE_ACCOUNT_KEY,
  LOGIN_ACCOUNTS_HISTORY_KEY,
  SAVED_ACCOUNTS_KEY,
  SAVED_LOGIN_CREDENTIALS_KEY,
} from '~/auth/constants'
import type { CredentialSession, SavedAccount, SavedLoginCredentials } from '~/auth/types'

export const useAccountRegistry = createGlobalState(() => {
  const savedCredentials = useStorage<SavedLoginCredentials[]>(
    SAVED_LOGIN_CREDENTIALS_KEY,
    [],
    undefined,
    { shallow: true, deep: false },
  )
  const profiles = useStorage<SavedAccount[]>(SAVED_ACCOUNTS_KEY, [], undefined, {
    shallow: true,
    deep: false,
  })
  const sessions = useSessionStorage<Record<string, CredentialSession>>(
    ACCOUNT_SESSIONS_KEY,
    {},
    {
      shallow: true,
      deep: false,
    },
  )
  const bridgeAccountKey = useSessionStorage(BRIDGE_ACCOUNT_KEY, '', { shallow: true, deep: false })
  const loginHistory = useStorage<Record<string, string[]>>(
    LOGIN_ACCOUNTS_HISTORY_KEY,
    {},
    undefined,
    { shallow: true, deep: false },
  )
  const { session } = useCredentialSession()
  const currentKey = computed(() => {
    if (session.value?.userId !== undefined) return `user:${session.value.userId}`
    if (session.value?.account) return `credentials:${session.value.account}`
    return bridgeAccountKey.value
  })
  const accounts = computed(() => {
    const legacyAccounts = savedCredentials.value.map((saved): SavedAccount => ({
      key: saved.userId === undefined ? `credentials:${saved.account}` : `user:${saved.userId}`,
      userId: saved.userId,
      account: saved.account,
      num: '',
      nick: '',
      avatar: '',
      bridge: false,
    }))
    return profiles.value.reduceRight(mergeAccount, legacyAccounts)
  })

  function rememberAccount(account: SavedAccount, login: CredentialSession): void {
    profiles.value = mergeAccount(profiles.value, account)
    sessions.value = { ...sessions.value, [account.key]: login }
    if (login.source === 'bridge') bridgeAccountKey.value = account.key
  }

  function forgetAccount(key: string): void {
    const target = accounts.value.find((saved) => saved.key === key)
    if (!target) return
    const relatedKeys = new Set(
      [
        key,
        target.userId === undefined ? undefined : `user:${target.userId}`,
        target.account ? `credentials:${target.account}` : undefined,
      ].filter((entry): entry is string => entry !== undefined),
    )
    profiles.value = profiles.value.filter(
      (saved) =>
        !relatedKeys.has(saved.key) &&
        (target.account === undefined || saved.account !== target.account),
    )
    savedCredentials.value = savedCredentials.value.filter(
      (saved) =>
        (target.userId === undefined || saved.userId !== target.userId) &&
        (target.account === undefined || saved.account !== target.account),
    )
    const remainingSessions = { ...sessions.value }
    for (const related of relatedKeys) delete remainingSessions[related]
    sessions.value = remainingSessions
    if (bridgeAccountKey.value === key) bridgeAccountKey.value = ''
    if (target.account) {
      const history = { ...loginHistory.value }
      for (const code of Object.keys(history)) {
        const names = history[code].filter((name) => name !== target.account)
        if (names.length === 0) delete history[code]
        else history[code] = names
      }
      loginHistory.value = history
    }
  }

  return { savedCredentials, accounts, sessions, currentKey, rememberAccount, forgetAccount }
})
