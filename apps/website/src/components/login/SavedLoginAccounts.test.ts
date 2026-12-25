// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, shallowRef } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { WeilaApiError } from '~/api/client'
import type { CredentialSession, SavedAccount } from '~/auth/types'
import SavedLoginAccounts from './SavedLoginAccounts.vue'

const mocks = vi.hoisted(() => ({ selectAccount: vi.fn() }))

const accounts = shallowRef<SavedAccount[]>([])
const sessions = shallowRef<Record<string, CredentialSession>>({})
const currentKey = shallowRef('')

vi.mock('~/composables/useAccounts', () => ({
  useAccounts: () => ({
    accounts,
    sessions,
    currentKey,
    selectAccount: mocks.selectAccount,
  }),
}))

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
  accounts.value = []
  sessions.value = {}
  currentKey.value = ''
  mocks.selectAccount.mockReset()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        login: {
          savedAccounts: 'Saved accounts',
          currentAccount: 'Current account',
          switching: 'Switching…',
          addAccount: 'Add account',
          appAccount: 'App account',
          sessionExpired: 'Sign in again',
        },
      },
    },
  })
}

async function mountAccounts(canAddAccount = false): Promise<HTMLElement> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => h(SavedLoginAccounts, { canAddAccount }) } },
      { path: '/login', component: { render: () => null } },
    ],
  })
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(RouterView) })
  app.use(router)
  app.use(createTestI18n())
  await router.push('/')
  await router.isReady()
  app.mount(host)
  active = { app, host }
  return host
}

function savedAccount(overrides: Partial<SavedAccount> & { key: string }): SavedAccount {
  return { num: '', nick: '', avatar: '', bridge: false, ...overrides }
}

function sectionRoot(host: HTMLElement): HTMLElement {
  const section = host.querySelector<HTMLElement>('section')
  if (!section) throw new Error('saved accounts section is missing')
  return section
}

function rowButtons(host: HTMLElement): HTMLButtonElement[] {
  return [...host.querySelectorAll<HTMLButtonElement>('ul > li > button')]
}

function statusSlot(button: HTMLElement): HTMLElement {
  const slot = button.lastElementChild
  if (!(slot instanceof HTMLElement)) throw new Error('status slot is missing')
  return slot
}

function statusSizer(slot: HTMLElement): HTMLElement {
  const sizer = slot.querySelector<HTMLElement>('.invisible')
  if (!sizer) throw new Error('status sizer is missing')
  return sizer
}

function visibleStatus(slot: HTMLElement): HTMLElement {
  const label = [...slot.children].find((child) => child.classList.contains('absolute'))
  if (!(label instanceof HTMLElement)) throw new Error('visible status is missing')
  return label
}

function truncatedLines(button: HTMLElement): HTMLElement[] {
  return [...button.querySelectorAll<HTMLElement>('span.block.truncate')]
}

describe('SavedLoginAccounts', () => {
  it('reserves the filled height of one saved account while the list is empty', async () => {
    const host = await mountAccounts(false)
    const section = sectionRoot(host)

    expect(section.classList.contains('min-h-[6.75rem]')).toBe(true)
    expect(section.classList.contains('min-h-[10.5rem]')).toBe(false)
    expect(section.querySelector('h2')).toBeNull()
    expect(rowButtons(host)).toHaveLength(0)

    accounts.value = [
      savedAccount({ key: 'user:1', userId: 1, account: 'alice', num: '10001', nick: 'Alice' }),
    ]
    await flush()

    expect(section.classList.contains('min-h-[6.75rem]')).toBe(false)
    expect(section.classList.contains('min-h-[10.5rem]')).toBe(false)
    expect(section.querySelector('h2')?.textContent?.trim()).toBe('Saved accounts')
    expect(rowButtons(host)).toHaveLength(1)
  })

  it('includes the add-account button in the reserved height when adding is allowed', async () => {
    const host = await mountAccounts(true)
    const section = sectionRoot(host)

    expect(section.classList.contains('min-h-[10.5rem]')).toBe(true)
    expect(section.classList.contains('min-h-[6.75rem]')).toBe(false)
    expect(host.querySelector('a[href="/login"]')?.textContent?.trim()).toBe('Add account')

    accounts.value = [
      savedAccount({ key: 'user:1', userId: 1, account: 'alice', num: '10001', nick: 'Alice' }),
    ]
    await flush()

    expect(section.classList.contains('min-h-[10.5rem]')).toBe(false)
  })

  it('hides the add-account link when adding is not allowed', async () => {
    const host = await mountAccounts(false)

    expect(host.querySelector('a[href="/login"]')).toBeNull()
  })

  it('puts the full value in the title of each truncated line', async () => {
    accounts.value = [
      savedAccount({
        key: 'user:1',
        userId: 1,
        account: 'alice',
        num: '10001',
        nick: 'A very long nickname',
      }),
      savedAccount({ key: 'credentials:bob', account: 'bob' }),
      savedAccount({ key: 'user:3', userId: 3, num: '10003', nick: 'Bridge', bridge: true }),
    ]
    const host = await mountAccounts()
    const [profile, legacy, bridge] = rowButtons(host)
    const profileLines = truncatedLines(profile)
    expect(profileLines[0]?.textContent?.trim()).toBe('A very long nickname')
    expect(profileLines[0]?.getAttribute('title')).toBe('A very long nickname')
    expect(profileLines[1]?.textContent?.trim()).toBe('10001')
    expect(profileLines[1]?.getAttribute('title')).toBe('10001')

    const legacyLines = truncatedLines(legacy)
    expect(legacyLines[0]?.textContent?.trim()).toBe('bob')
    expect(legacyLines[0]?.getAttribute('title')).toBe('bob')
    expect(legacyLines[1]?.textContent?.trim()).toBe('bob')
    expect(legacyLines[1]?.getAttribute('title')).toBe('bob')

    const bridgeLines = truncatedLines(bridge)
    expect(bridgeLines[1]?.textContent?.replace(/\s+/g, ' ').trim()).toBe('10003 App account')
    expect(bridgeLines[1]?.getAttribute('title')).toBe('10003')
  })

  it('keeps one fixed-size trailing status slot sized for every state', async () => {
    accounts.value = [savedAccount({ key: 'credentials:alice', account: 'alice' })]
    sessions.value = { 'credentials:alice': { token: 'tok', account: 'alice' } }
    const host = await mountAccounts()
    const slot = statusSlot(rowButtons(host)[0])

    expect(slot.classList.contains('flex-none')).toBe(true)
    expect(slot.classList.contains('justify-end')).toBe(true)
    expect(slot.classList.contains('whitespace-nowrap')).toBe(true)

    const sizer = statusSizer(slot)
    expect(sizer.classList.contains('invisible')).toBe(true)
    expect(sizer.getAttribute('aria-hidden')).toBe('true')
    expect(sizer.textContent).toContain('Switching…')
    expect(sizer.textContent).toContain('Current account')
    expect(sizer.textContent).toContain('Sign in again')
    expect(sizer.querySelector('.i-ph-caret-right')).not.toBeNull()
    expect(visibleStatus(slot).querySelector('.i-ph-caret-right')).not.toBeNull()
  })

  it('shows the current account label without replacing the status slot', async () => {
    accounts.value = [savedAccount({ key: 'credentials:alice', account: 'alice' })]
    currentKey.value = 'credentials:alice'
    const host = await mountAccounts()
    const button = rowButtons(host)[0]
    const slot = statusSlot(button)

    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(button.classList.contains('bg-surface-selected')).toBe(true)
    expect(visibleStatus(slot).textContent?.trim()).toBe('Current account')
    expect(statusSizer(slot).textContent).toContain('Current account')
  })

  it('marks a listing without credentials or session as expired', async () => {
    accounts.value = [savedAccount({ key: 'user:2', userId: 2 })]
    const host = await mountAccounts()
    const button = rowButtons(host)[0]

    expect(button.disabled).toBe(true)
    expect(visibleStatus(statusSlot(button)).textContent?.trim()).toBe('Sign in again')
  })

  it('shows the switching label while the switch is pending', async () => {
    accounts.value = [savedAccount({ key: 'credentials:alice', account: 'alice' })]
    sessions.value = { 'credentials:alice': { token: 'tok', account: 'alice' } }
    const pending = deferred<void>()
    mocks.selectAccount.mockReturnValueOnce(pending.promise)
    const host = await mountAccounts()

    rowButtons(host)[0].click()
    await flush()

    expect(mocks.selectAccount).toHaveBeenCalledOnce()
    const button = rowButtons(host)[0]
    expect(button.disabled).toBe(true)
    expect(visibleStatus(statusSlot(button)).textContent?.trim()).toBe('Switching…')

    pending.resolve()
    await flush()

    expect(button.disabled).toBe(false)
    expect(visibleStatus(statusSlot(button)).querySelector('.i-ph-caret-right')).not.toBeNull()
  })

  it('shows a failed switch as an alert inside the reserved error slot', async () => {
    accounts.value = [savedAccount({ key: 'credentials:alice', account: 'alice' })]
    mocks.selectAccount.mockRejectedValueOnce(new WeilaApiError(1, 'err', 'Account switch failed'))
    const host = await mountAccounts(true)
    const errorSlot = sectionRoot(host).querySelector<HTMLElement>('div.min-h-4')

    expect(errorSlot).not.toBeNull()
    expect(errorSlot?.classList.contains('break-words')).toBe(true)
    expect(host.querySelector('[role="alert"]')).toBeNull()
    rowButtons(host)[0].click()
    await flush()

    expect(errorSlot?.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'Account switch failed',
    )
    expect(host.querySelector('a[href="/login"]')).not.toBeNull()
  })
})
