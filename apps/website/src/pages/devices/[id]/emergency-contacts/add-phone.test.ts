// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import AddPhonePage from './add-phone.vue'

const apiMocks = vi.hoisted(() => ({
  addEmergencyPhoneContact: vi.fn(),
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
  apiMocks.addEmergencyPhoneContact.mockReset()
  showToast.mockReset()
})

async function mountAddPhone() {
  mounted = await mountPage(AddPhonePage, {
    path: '/devices/:id/emergency-contacts/add-phone',
    url: '/devices/1/emergency-contacts/add-phone',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function saveButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === '保存',
  )
  if (!button) throw new Error('save button is missing')
  return button
}

function fill(host: HTMLElement, index: number, value: string): void {
  const input = host.querySelectorAll<HTMLInputElement>('input')[index]
  if (!input) throw new Error(`input ${index} is missing`)
  input.value = value
  input.dispatchEvent(new Event('input'))
}

describe('add-phone form errors', () => {
  it('renders the phone error inline instead of toasting when both fields are empty', async () => {
    const page = await mountAddPhone()

    saveButton(page.host).click()
    await flush()

    const alert = [...page.host.querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('请输入正确的电话号码。'),
    )
    expect(alert?.textContent).toContain('请输入正确的电话号码。')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('submits valid fields through the API and keeps the success toast', async () => {
    apiMocks.addEmergencyPhoneContact.mockResolvedValue(undefined)
    const page = await mountAddPhone()

    fill(page.host, 0, '13800138000')
    fill(page.host, 1, '张三')
    saveButton(page.host).click()
    await flush()
    await flush()

    expect(apiMocks.addEmergencyPhoneContact).toHaveBeenCalledWith(1, '张三', '13800138000')
    expect(showToast).toHaveBeenCalledWith('紧急联系人已添加。')
  })

  it('shows the API message for a server rejection', async () => {
    apiMocks.addEmergencyPhoneContact.mockRejectedValue(new WeilaApiError(5, '', '该号码已存在'))
    const page = await mountAddPhone()

    fill(page.host, 0, '13800138000')
    fill(page.host, 1, '张三')
    saveButton(page.host).click()
    await flush()
    await flush()

    expect(page.host.textContent).toContain('该号码已存在')
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the network fallback for a raw fetch failure', async () => {
    apiMocks.addEmergencyPhoneContact.mockRejectedValue(new TypeError('Failed to fetch'))
    const page = await mountAddPhone()

    fill(page.host, 0, '13800138000')
    fill(page.host, 1, '张三')
    saveButton(page.host).click()
    await flush()
    await flush()

    expect(page.host.textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(page.host.textContent).not.toContain('Failed to fetch')
  })

  it('submits on Enter in the name field unless an IME composition is active', async () => {
    apiMocks.addEmergencyPhoneContact.mockResolvedValue(undefined)
    const page = await mountAddPhone()

    fill(page.host, 0, '13800138000')
    fill(page.host, 1, '张三')
    const nameInput = page.host.querySelectorAll<HTMLInputElement>('input')[1]
    if (!nameInput) throw new Error('name input is missing')

    const composingEnter = new KeyboardEvent('keydown', { key: 'Enter' })
    Object.defineProperty(composingEnter, 'isComposing', { value: true })
    nameInput.dispatchEvent(composingEnter)
    await flush()
    expect(apiMocks.addEmergencyPhoneContact).not.toHaveBeenCalled()

    nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flush()
    await flush()
    expect(apiMocks.addEmergencyPhoneContact).toHaveBeenCalledWith(1, '张三', '13800138000')
  })

  it('guides the mobile keyboard for the phone and name inputs', async () => {
    const page = await mountAddPhone()
    const phoneInput = page.host.querySelectorAll<HTMLInputElement>('input')[0]
    const nameInput = page.host.querySelectorAll<HTMLInputElement>('input')[1]

    expect(phoneInput?.getAttribute('enterkeyhint')).toBe('next')
    expect(phoneInput?.getAttribute('autocomplete')).toBe('off')
    expect(nameInput?.getAttribute('enterkeyhint')).toBe('done')
    expect(nameInput?.getAttribute('autocapitalize')).toBe('off')
    expect(nameInput?.getAttribute('spellcheck')).toBe('false')
  })
})
