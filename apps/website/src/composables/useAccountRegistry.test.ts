// @vitest-environment jsdom
import { nextTick } from 'vue'
import { describe, expect, it } from 'vite-plus/test'
import {
  ACCOUNT_SESSIONS_KEY,
  LOGIN_ACCOUNTS_HISTORY_KEY,
  SAVED_ACCOUNTS_KEY,
  SAVED_LOGIN_CREDENTIALS_KEY,
} from '~/auth/constants'
import type { CredentialSession, SavedAccount } from '~/auth/types'
import { useAccountRegistry } from './useAccountRegistry'

const bob: SavedAccount = {
  key: 'user:2',
  userId: 2,
  account: 'bob',
  num: '10002',
  nick: 'Bob',
  avatar: '',
  bridge: false,
}
const alice: SavedAccount = {
  key: 'user:3',
  userId: 3,
  account: 'alice',
  num: '10003',
  nick: 'Alice',
  avatar: '',
  bridge: false,
}

const session = (account: string, userId: number): CredentialSession => ({
  token: `token-${account}`,
  userId,
  account,
  source: 'credentials',
})

localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify([bob, alice]))
localStorage.setItem(
  SAVED_LOGIN_CREDENTIALS_KEY,
  JSON.stringify([
    { account: 'bob', password: 'p-bob', userId: 2 },
    { account: 'alice', password: 'p-alice', userId: 3 },
  ]),
)
sessionStorage.setItem(
  ACCOUNT_SESSIONS_KEY,
  JSON.stringify({ 'user:2': session('bob', 2), 'user:3': session('alice', 3) }),
)
localStorage.setItem(
  LOGIN_ACCOUNTS_HISTORY_KEY,
  JSON.stringify({ '0': ['bob', 'alice'], '86': ['bob', 'carol'] }),
)

const registry = useAccountRegistry()

const storedHistory = (): Record<string, string[]> =>
  JSON.parse(localStorage.getItem(LOGIN_ACCOUNTS_HISTORY_KEY) ?? '{}')

describe('forgetAccount', () => {
  it('removes the saved record and the login page history suggestions', async () => {
    registry.forgetAccount('user:2')
    await nextTick()

    expect(registry.accounts.value.map((saved) => saved.account)).toEqual(['alice'])
    expect(registry.savedCredentials.value.map((saved) => saved.account)).toEqual(['alice'])
    expect(Object.keys(registry.sessions.value)).toEqual(['user:3'])
    expect(storedHistory()).toEqual({ '0': ['alice'], '86': ['carol'] })
  })

  it('keeps every record when the key matches no saved account', () => {
    registry.forgetAccount('user:404')

    expect(registry.accounts.value.map((saved) => saved.account)).toEqual(['alice'])
    expect(registry.savedCredentials.value.map((saved) => saved.account)).toEqual(['alice'])
    expect(storedHistory()).toEqual({ '0': ['alice'], '86': ['carol'] })
  })
})
