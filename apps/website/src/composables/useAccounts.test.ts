// @vitest-environment jsdom
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { useAccounts } from './useAccounts'

const mocks = vi.hoisted(() => ({
  loginWithCredentials: vi.fn(),
  startWeilaSession: vi.fn(),
}))

vi.mock('@vois/webview-bridge/debug', () => ({ loginWithCredentials: mocks.loginWithCredentials }))
vi.mock('~/weila/core', () => ({ startWeilaSession: mocks.startWeilaSession }))

const apps: App[] = []

function mountAccounts() {
  let accounts!: ReturnType<typeof useAccounts>
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    setup() {
      accounts = useAccounts()
      return () => null
    },
  })
  app.use(createPinia())
  app.use(PiniaColada)
  app.mount(host)
  apps.push(app)
  return accounts
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  mocks.loginWithCredentials.mockReset()
  mocks.startWeilaSession.mockReset()
})

afterEach(() => {
  for (const app of apps.splice(0)) app.unmount()
})

describe('useAccounts sign-in ordering', () => {
  it('keeps the later-initiated sign-in when an earlier one resolves last', async () => {
    const accounts = mountAccounts()
    const first = deferred<{ userId: number; token: string }>()
    const second = deferred<{ userId: number; token: string }>()
    mocks.loginWithCredentials
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const firstSignIn = accounts.signIn('alice', 'pw1')
    const secondSignIn = accounts.signIn('bob', 'pw2')

    second.resolve({ userId: 2, token: 'token-bob' })
    await secondSignIn
    expect(accounts.session.value?.token).toBe('token-bob')

    first.resolve({ userId: 1, token: 'token-alice' })
    await firstSignIn

    expect(accounts.session.value?.token).toBe('token-bob')
    expect(accounts.session.value?.userId).toBe(2)
  })

  it('starts the weila session with the winning sign-in credentials only', async () => {
    const accounts = mountAccounts()
    const first = deferred<{ userId: number; token: string }>()
    const second = deferred<{ userId: number; token: string }>()
    mocks.loginWithCredentials
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise)

    const firstSignIn = accounts.signIn('alice', 'pw1')
    const secondSignIn = accounts.signIn('bob', 'pw2')
    second.resolve({ userId: 2, token: 'token-bob' })
    await secondSignIn
    first.resolve({ userId: 1, token: 'token-alice' })
    await firstSignIn

    expect(mocks.startWeilaSession).toHaveBeenCalledTimes(1)
    expect(mocks.startWeilaSession).toHaveBeenCalledWith({
      account: 'bob',
      password: 'pw2',
      countryCode: '0',
    })
  })
})
