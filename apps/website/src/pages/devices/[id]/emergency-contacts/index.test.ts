// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import EmergencyContactsPage from './index.vue'

const apiMocks = vi.hoisted(() => ({
  getEmergencyContacts: vi.fn(),
  getDeviceDetail: vi.fn(),
  removeEmergencyContact: vi.fn(),
  createSosRenewOrder: vi.fn(),
  createWechatAppOrder: vi.fn(),
  confirmWechatPayment: vi.fn(),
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
  apiMocks.getEmergencyContacts.mockReset()
  apiMocks.getDeviceDetail.mockReset()
  apiMocks.removeEmergencyContact.mockReset()
  showToast.mockReset()
})

const contactsFixture = {
  contacts: [{ type: 'friend', userId: 2, name: '张三', number: '13800000000', avatar: '' }],
  quota: { friendMax: 5, phoneMax: 5, sosRemaining: 3 },
}

async function mountContacts() {
  apiMocks.getEmergencyContacts.mockResolvedValue(contactsFixture)
  apiMocks.getDeviceDetail.mockResolvedValue({ emergencySupport: true })
  mounted = await mountPage(EmergencyContactsPage, {
    path: '/devices/:id/emergency-contacts',
    url: '/devices/1/emergency-contacts',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function swipeButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="删除紧急联系人"]')
  if (!button) throw new Error('swipe remove button is missing')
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

describe('emergency contacts swipe remove', () => {
  it('keeps the remove action keyboard reachable and opens the same confirm modal', async () => {
    const page = await mountContacts()

    swipeButton(page.host).click()
    await flush()

    expect(dialogContent().textContent).toContain('删除紧急联系人')
    expect(dialogContent().textContent).toContain('张三 (13800000000)')
  })

  it('removes the contact through the confirmed swipe action', async () => {
    const page = await mountContacts()

    swipeButton(page.host).click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.removeEmergencyContact).toHaveBeenCalledWith(1, '13800000000', 'friend')
    expect(showToast).toHaveBeenCalledWith('紧急联系人已删除。')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('shows the network fallback inside the modal when removal fails', async () => {
    const page = await mountContacts()
    apiMocks.removeEmergencyContact.mockRejectedValue(new TypeError('Failed to fetch'))

    swipeButton(page.host).click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
  })
})
