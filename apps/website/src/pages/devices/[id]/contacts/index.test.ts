// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import ContactsPage from './index.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceFriends: vi.fn(),
  removeDeviceFriend: vi.fn(),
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
  apiMocks.removeDeviceFriend.mockReset()
  showToast.mockReset()
})

const friendFixture = {
  userId: 2,
  userNum: '100002',
  nick: '张三',
  avatar: '',
  online: false,
}

async function mountContacts() {
  apiMocks.getDeviceFriends.mockResolvedValue([friendFixture])
  mounted = await mountPage(ContactsPage, {
    path: '/devices/:id/contacts',
    url: '/devices/1/contacts',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function swipeButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="删除联系人"]')
  if (!button) throw new Error('swipe delete button is missing')
  return button
}

function rowButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes('张三'),
  )
  if (!button) throw new Error('contact row is missing')
  return button
}

function dialogContent(): HTMLElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  return content
}

function modalButton(label: string): HTMLButtonElement {
  const button = [...dialogContent().querySelectorAll<HTMLButtonElement>('footer button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

describe('contacts swipe delete', () => {
  it('opens the same confirm modal and deletes through the swipe action', async () => {
    const page = await mountContacts()

    swipeButton(page.host).click()
    await flush()

    expect(dialogContent().textContent).toContain('删除联系人')
    expect(dialogContent().textContent).toContain('确定要从联系人中删除张三吗？')

    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.removeDeviceFriend).toHaveBeenCalledWith(1, 2)
    expect(showToast).toHaveBeenCalledWith('联系人已删除。')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('keeps the row tap navigation when the row is closed', async () => {
    const page = await mountContacts()

    rowButton(page.host).click()
    await flush()

    expect(page.router.currentRoute.value.path).toBe('/devices/1/contacts/2')
  })

  it('shows the network fallback inside the modal when deletion fails', async () => {
    const page = await mountContacts()
    apiMocks.removeDeviceFriend.mockRejectedValue(new TypeError('Failed to fetch'))

    swipeButton(page.host).click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
  })
})
