// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import ContactDetailPage from './[contactId].vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceFriends: vi.fn(),
  removeDeviceFriend: vi.fn(),
  updateFriendRemark: vi.fn(),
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
  apiMocks.updateFriendRemark.mockReset()
  showToast.mockReset()
})

const friend = {
  userId: 2,
  userNum: '100002',
  nick: '张三',
  avatar: '',
  online: false,
}

async function mountContactDetail(overrides: Partial<typeof friend> = {}) {
  apiMocks.getDeviceFriends.mockResolvedValue([{ ...friend, ...overrides }])
  mounted = await mountPage(ContactDetailPage, {
    path: '/devices/:id/contacts/:contactId',
    url: '/devices/1/contacts/2',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function buttonWithText(host: HTMLElement, text: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes(text),
  )
  if (!button) throw new Error(`${text} button is missing`)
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

describe('contact detail form errors', () => {
  it('renders a failed remark save inside the editor and keeps the modal open', async () => {
    const page = await mountContactDetail()
    apiMocks.updateFriendRemark.mockRejectedValue(new WeilaApiError(5, '', '网络开小差了'))

    buttonWithText(page.host, '备注').click()
    await flush()

    expect(dialogContent().textContent).toContain('编辑备注')
    const input = dialogContent().querySelector<HTMLInputElement>('input')
    if (!input) throw new Error('remark input is missing')
    input.value = '测试备注'
    input.dispatchEvent(new Event('input'))

    modalButton('确认').click()
    await flush()
    await flush()

    const alert = [...dialogContent().querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('网络开小差了'),
    )
    expect(alert?.textContent).toContain('网络开小差了')
    expect(dialogContent().textContent).toContain('编辑备注')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the network fallback instead of a raw fetch failure on remark save', async () => {
    const page = await mountContactDetail()
    apiMocks.updateFriendRemark.mockRejectedValue(new TypeError('Failed to fetch'))

    buttonWithText(page.host, '备注').click()
    await flush()

    const input = dialogContent().querySelector<HTMLInputElement>('input')
    if (!input) throw new Error('remark input is missing')
    input.value = '测试备注'
    input.dispatchEvent(new Event('input'))

    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the network fallback when removing fails with a network error', async () => {
    const page = await mountContactDetail()
    apiMocks.removeDeviceFriend.mockRejectedValue(new TypeError('Failed to fetch'))

    buttonWithText(page.host, '删除联系人').click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
  })
})

describe('contact detail heading', () => {
  it('lets a long unbroken nick wrap inside the heading', async () => {
    const longNick = 'A'.repeat(80)
    const page = await mountContactDetail({ nick: longNick })

    const heading = page.host.querySelector('h2')
    expect(heading?.textContent?.trim()).toBe(longNick)
    expect(heading?.classList.contains('max-w-full')).toBe(true)
    expect(heading?.classList.contains('break-words')).toBe(true)
  })

  it('falls back when the nick is blank', async () => {
    const page = await mountContactDetail({ nick: '   ' })

    expect(page.host.querySelector('h2')?.textContent?.trim()).toBe('暂无')
  })
})
