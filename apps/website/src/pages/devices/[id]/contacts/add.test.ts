// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import AddContactsPage from './add.vue'

const apiMocks = vi.hoisted(() => ({
  getFriends: vi.fn(),
  getDeviceFriends: vi.fn(),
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
  apiMocks.getFriends.mockReset()
  apiMocks.getDeviceFriends.mockReset()
  apiMocks.inviteDeviceFriend.mockReset()
  showToast.mockReset()
})

const selfDevice = {
  userId: 1,
  userNum: '301010281821',
  nick: '测试设备',
  avatar: '',
  online: false,
}
const friend = { userId: 2, userNum: '10300095', nick: '95鸿蒙手机', avatar: '', online: false }
const contact = { userId: 3, userNum: '10300096', nick: '相约星期六', avatar: '', online: false }

async function mountAddContacts() {
  apiMocks.getFriends.mockResolvedValue([selfDevice, friend, contact])
  apiMocks.getDeviceFriends.mockResolvedValue([])
  mounted = await mountPage(AddContactsPage, {
    path: '/devices/:id/contacts/add',
    url: '/devices/1/contacts/add',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function visibleNames(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
    .map((button) => button.querySelector('span[title]')?.textContent?.trim() ?? '')
    .filter(Boolean)
}

function buttonWithText(host: HTMLElement, text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`${text} button is missing`)
  return button
}

describe('add contacts picker', () => {
  it('leaves the device itself out of the list and out of select all', async () => {
    const page = await mountAddContacts()

    expect(visibleNames(page.host)).toEqual(['95鸿蒙手机', '相约星期六'])
    expect(page.host.textContent).not.toContain(selfDevice.nick)

    buttonWithText(page.host, '全选').click()
    await flush()

    expect(buttonWithText(page.host, '添加 2 位联系人')).toBeTruthy()
  })

  it('reports no match when searching for the device itself', async () => {
    const page = await mountAddContacts()
    const input = page.host.querySelector<HTMLInputElement>('input[type="search"]')
    if (!input) throw new Error('search input is missing')

    input.value = selfDevice.nick
    input.dispatchEvent(new Event('input'))
    await flush()

    expect(visibleNames(page.host)).toEqual([])
    expect(page.host.textContent).toContain('未找到相关用户。')
  })
})
