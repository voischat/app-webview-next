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

function listbox(host: HTMLElement, label: string): HTMLElement {
  const box = [...host.querySelectorAll<HTMLElement>('[role="listbox"]')].find(
    (item) => item.getAttribute('aria-label') === label,
  )
  if (!box) throw new Error(`${label} listbox is missing`)
  return box
}

function optionOf(host: HTMLElement, columnLabel: string, optionLabel: string): HTMLElement {
  const option = [
    ...listbox(host, columnLabel).querySelectorAll<HTMLElement>(
      '[role="option"]:not([aria-hidden="true"])',
    ),
  ].find((item) => item.textContent?.trim() === optionLabel)
  if (!option) throw new Error(`${optionLabel} option is missing`)
  return option
}

function selectedLabels(host: HTMLElement): string[] {
  return [
    ...host.querySelectorAll<HTMLElement>(
      '[role="option"][aria-selected="true"]:not([aria-hidden="true"])',
    ),
  ].map((item) => item.textContent?.trim() ?? '')
}

describe('reminder edit time wheel', () => {
  it('loads the existing time into the wheel and saves the edited time', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7')

    expect(selectedLabels(page.host)).toEqual(['上午', '8', '00'])
    for (const label of ['时段', '时', '分']) {
      expect(
        listbox(page.host, label).querySelectorAll(
          '[role="option"][aria-selected="true"]:not([aria-hidden="true"])',
        ),
      ).toHaveLength(1)
    }

    optionOf(page.host, '时段', '下午').click()
    await flush()
    optionOf(page.host, '时', '9').click()
    await flush()

    expect(selectedLabels(page.host)).toEqual(['下午', '9', '00'])

    buttonWith(page.host, '确定').click()
    await flush()

    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(1, 7, {
      time: '21:00',
      content: '起床',
      repeat: 'once',
      repeatDays: [],
      ringDuration: 30,
      repeatCount: 3,
      repeatInterval: 5,
    })
    expect(showToast).toHaveBeenCalledWith('提醒已保存。')
  })

  it('writes a clicked minute into the saved time', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7')

    optionOf(page.host, '分', '15').click()
    await flush()

    expect(selectedLabels(page.host)).toEqual(['上午', '8', '15'])

    buttonWith(page.host, '确定').click()
    await flush()

    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ time: '08:15' }),
    )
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
