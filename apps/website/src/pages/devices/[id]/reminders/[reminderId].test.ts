// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import ReminderPage from './[reminderId].vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceReminders: vi.fn(),
  createDeviceReminder: vi.fn(),
  updateDeviceReminder: vi.fn(),
  removeDeviceReminder: vi.fn(),
}))

vi.mock('~/api/device', async (importOriginal) => ({
  ...(await importOriginal<typeof import('~/api/device')>()),
  getDeviceReminders: apiMocks.getDeviceReminders,
  createDeviceReminder: apiMocks.createDeviceReminder,
  updateDeviceReminder: apiMocks.updateDeviceReminder,
  removeDeviceReminder: apiMocks.removeDeviceReminder,
}))

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

const EXISTING = {
  reminderId: 7,
  time: '08:00',
  content: '起床',
  repeat: 'once',
  repeatDays: [],
  ringDuration: 30,
  repeatCount: 3,
  repeatInterval: 5,
} as const

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  showToast.mockReset()
})

async function mountReminder(url: string): Promise<MountedPage> {
  apiMocks.getDeviceReminders.mockResolvedValue(url.endsWith('/7') ? [EXISTING] : [])
  mounted = await mountPage(ReminderPage, {
    path: '/devices/:id/reminders/:reminderId?',
    url,
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function buttonWith(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function dialogButton(label: string): HTMLButtonElement {
  const content = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
  if (!content) throw new Error('dialog content is missing')
  const button = [...content.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} button is missing`)
  return button
}

function typeDialogText(value: string): void {
  const input = document.querySelector<HTMLInputElement>(
    '[data-slot="dialog-content"] input.input-field',
  )
  if (!input) throw new Error('editor input is missing')
  input.value = value
  input.dispatchEvent(new Event('input'))
}

describe('reminder time picker reset', () => {
  it('keeps the current time label and value when the native picker clears the input', async () => {
    const page = await mountReminder('/devices/1/reminders')
    const input = page.host.querySelector<HTMLInputElement>('input[type="time"]')
    if (!input) throw new Error('time input is missing')
    const label = input.closest('section')?.querySelector('.text-title')
    const before = label?.textContent
    expect(before).toMatch(/^(上午|下午) \d{1,2}:\d{2}$/)

    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await flush()

    expect(label?.textContent).toBe(before)
    expect(input.value).toMatch(/^\d{2}:\d{2}$/)
    expect(page.host.textContent).not.toContain('undefined')
  })
})

describe('reminder form errors', () => {
  it('renders the empty-content alert inline and opens no modal and toasts nothing', async () => {
    const page = await mountReminder('/devices/1/reminders')

    buttonWith(page.host, '确定').click()
    await flush()

    const alert = page.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('此项不能为空。')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(showToast).not.toHaveBeenCalled()
    expect(apiMocks.createDeviceReminder).not.toHaveBeenCalled()
  })

  it('saves after the content is filled through the editor and keeps the success toast', async () => {
    apiMocks.createDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders')

    const contentRow = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
      item.textContent?.includes('内容'),
    )
    if (!contentRow) throw new Error('content row is missing')
    contentRow.click()
    await flush()

    typeDialogText('起床')
    dialogButton('确认').click()
    await flush()

    buttonWith(page.host, '确定').click()
    await flush()

    expect(apiMocks.createDeviceReminder).toHaveBeenCalledWith(1, {
      time: expect.any(String),
      content: '起床',
      repeat: 'once',
      repeatDays: [],
      ringDuration: 30,
      repeatCount: 3,
      repeatInterval: 5,
    })
    expect(showToast).toHaveBeenCalledWith('提醒已保存。')
  })

  it('keeps the delete dialog open with the error inside when removal fails', async () => {
    apiMocks.removeDeviceReminder.mockRejectedValue(new Error('服务器繁忙'))
    const page = await mountReminder('/devices/1/reminders/7')

    buttonWith(page.host, '删除提醒').click()
    await flush()
    dialogButton('确认').click()
    await flush()

    const dialog = document.querySelector('[data-slot="dialog-content"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain('服务器繁忙')
    expect(showToast).not.toHaveBeenCalled()
  })
})
