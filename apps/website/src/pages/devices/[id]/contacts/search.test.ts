// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import SearchContactsPage from './search.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceFriends: vi.fn(),
  searchDeviceUsers: vi.fn(),
  inviteDeviceFriend: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  apiMocks.getDeviceFriends.mockReset()
  apiMocks.searchDeviceUsers.mockReset()
  apiMocks.inviteDeviceFriend.mockReset()
  showToast.mockReset()
  useAccountRegistry().forgetAccount('user:2')
})

const user = { userId: 2, userNum: '10300095', nick: '王五', avatar: '', online: false }

async function mountSearchContacts(searchResults = [user]) {
  apiMocks.getDeviceFriends.mockResolvedValue([])
  apiMocks.searchDeviceUsers.mockResolvedValue(searchResults)
  mounted = await mountPage(SearchContactsPage, {
    path: '/devices/:id/contacts/search',
    url: '/devices/1/contacts/search',
  })
  await flush()
  return mounted
}

async function searchFor(page: MountedPage, keyword: string): Promise<void> {
  const input = page.host.querySelector<HTMLInputElement>('input[type="search"]')
  if (!input) throw new Error('search input is missing')
  input.value = keyword
  input.dispatchEvent(new Event('input'))
  await flush()
  input.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await flush()
  await flush()
}

describe('contact search actions', () => {
  it('gives the apply action the shared press shortcut', async () => {
    const page = await mountSearchContacts()
    await searchFor(page, '10300095')

    const apply = page.host.querySelector<HTMLButtonElement>('main ul li button')
    expect(apply?.textContent).toContain('Apply to add')
    expect(apply?.classList.contains('press')).toBe(true)
    expect(apply?.classList.contains('active:scale-[0.97]')).toBe(false)
  })

  it('shows the searching account itself as already added', async () => {
    useAccountRegistry().rememberAccount(
      { key: 'user:2', userId: 2, num: '10300095', nick: '王五', avatar: '', bridge: true },
      { token: 'dummy-token', userId: 2, source: 'bridge' },
    )
    const page = await mountSearchContacts()
    await searchFor(page, '10300095')

    const row = page.host.querySelector('main ul li')
    expect(row?.textContent).toContain('Already added')
    expect(page.host.querySelector('main ul li button')).toBeNull()
  })

  it('shows the managed device itself as already added', async () => {
    const page = await mountSearchContacts([{ ...user, userId: 1 }])
    await searchFor(page, '10300095')

    const row = page.host.querySelector('main ul li')
    expect(row?.textContent).toContain('Already added')
    expect(page.host.querySelector('main ul li button')).toBeNull()
  })
})
