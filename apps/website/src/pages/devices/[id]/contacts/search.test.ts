// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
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
})

const user = { userId: 2, userNum: '10300095', nick: '王五', avatar: '', online: false }

async function mountSearchContacts() {
  apiMocks.getDeviceFriends.mockResolvedValue([])
  apiMocks.searchDeviceUsers.mockResolvedValue([user])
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
})
