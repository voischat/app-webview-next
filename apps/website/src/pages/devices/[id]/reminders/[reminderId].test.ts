// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'
import { WeilaApiError } from '~/api/client'
import type { DeviceReminder } from '~/api/device'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import ReminderPage from './[reminderId].vue'

const TEST_DIR_URL = import.meta.url
const UNO_CONFIG = readFileSync(
  fileURLToPath(new URL('../../../../../uno.config.ts', TEST_DIR_URL)),
  'utf8',
)

function shortcut(name: string): string {
  const match = new RegExp(`['"]?${name}['"]?:\\s*'([^']+)'`).exec(UNO_CONFIG)
  if (match === null) throw new Error(`uno.config.ts is missing the ${name} shortcut`)
  return match[1]
}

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

const EXISTING: DeviceReminder = {
  reminderId: 7,
  time: '08:00',
  content: '起床',
  repeat: 'once',
  repeatDays: [],
  ringDuration: 30,
  repeatCount: 3,
  repeatInterval: 5,
}

const MONTHLY: DeviceReminder = {
  reminderId: 7,
  time: '08:00',
  content: '吃药',
  repeat: 'monthly',
  repeatDays: [15],
  ringDuration: 30,
  repeatCount: 3,
  repeatInterval: 5,
}

let mounted: MountedPage | null = null

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  showToast.mockReset()
})

async function mountReminder(
  url: string,
  reminder: DeviceReminder = EXISTING,
): Promise<MountedPage> {
  apiMocks.getDeviceReminders.mockResolvedValue(url.endsWith('/7') ? [reminder] : [])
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

function rowButton(host: HTMLElement, label: string): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.querySelector('span')?.textContent?.trim() === label,
  )
  if (!button) throw new Error(`${label} row is missing`)
  return button
}

function intervalCard(host: HTMLElement): HTMLElement {
  const card = host.querySelector<HTMLElement>('[role="group"][aria-label="重复响铃间隔"]')
  if (!card) throw new Error('interval picker card is missing')
  return card
}

function intervalChip(host: HTMLElement, label: string): HTMLButtonElement {
  const chip = [...intervalCard(host).querySelectorAll<HTMLButtonElement>('button')].find(
    (item) => item.textContent?.trim() === label,
  )
  if (!chip) throw new Error(`${label} interval chip is missing`)
  return chip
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
  it('renders the empty-content alert inline under the content row, opens no modal and toasts nothing', async () => {
    const page = await mountReminder('/devices/1/reminders')

    buttonWith(page.host, '确定').click()
    await flush()

    const alert = page.host.querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('此项不能为空。')
    const timeCard = page.host.querySelector<HTMLElement>('.reminder-time-card')
    const contentRow = rowButton(page.host, '内容')
    if (!alert || !timeCard) throw new Error('alert and time card are missing')
    expect(page.host.querySelectorAll('[role="alert"]')).toHaveLength(1)
    expect(
      timeCard.compareDocumentPosition(contentRow) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      contentRow.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(contentRow.nextElementSibling).toBe(alert.parentElement)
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

  it('keeps the delete dialog open with the server error inside when removal fails', async () => {
    apiMocks.removeDeviceReminder.mockRejectedValue(new WeilaApiError(5, 'busy', '服务器繁忙'))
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

  it('shows the network fallback inside the delete dialog for a plain failure', async () => {
    apiMocks.removeDeviceReminder.mockRejectedValue(new Error('Failed to fetch'))
    const page = await mountReminder('/devices/1/reminders/7')

    buttonWith(page.host, '删除提醒').click()
    await flush()
    dialogButton('确认').click()
    await flush()

    const dialog = document.querySelector('[data-slot="dialog-content"]')
    expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain(
      '无法连接服务器，请检查网络后重试。',
    )
  })

  it('shows the network fallback above the time card when saving fails with a plain error', async () => {
    apiMocks.updateDeviceReminder.mockRejectedValue(new Error('Failed to fetch'))
    const page = await mountReminder('/devices/1/reminders/7')

    buttonWith(page.host, '确定').click()
    await flush()

    const alert = page.host.querySelector('[role="alert"]')
    const timeCard = page.host.querySelector<HTMLElement>('.reminder-time-card')
    expect(alert?.textContent).toContain('无法连接服务器，请检查网络后重试。')
    if (!alert || !timeCard) throw new Error('alert and time card are missing')
    expect(alert.compareDocumentPosition(timeCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})

describe('reminder custom repeat', () => {
  it('renders the required-days alert under the day chips and clears it on selection', async () => {
    const page = await mountReminder('/devices/1/reminders')

    rowButton(page.host, '重复').click()
    await flush()
    dialogButton('自定义').click()
    await flush()

    const picker = document.querySelector('[data-slot="dialog-content"]')
    expect(picker?.querySelectorAll('[aria-pressed]')).toHaveLength(7)

    dialogButton('确认').click()
    await flush()

    const openPicker = document.querySelector('[data-slot="dialog-content"]')
    const alert = openPicker?.querySelector('[role="alert"]')
    const chips = [...(openPicker?.querySelectorAll<HTMLElement>('[aria-pressed]') ?? [])]
    if (!alert || chips.length === 0) throw new Error('custom day alert or chips are missing')
    expect(alert.textContent).toContain('请至少选择一天')
    const lastChip = chips[chips.length - 1]
    expect(lastChip.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    dialogButton('周一').click()
    await nextTick()
    expect(openPicker?.querySelector('[role="alert"]')).toBeNull()
    dialogButton('确认').click()
    await flush()

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(rowButton(page.host, '重复').textContent).toContain('周一')
  })
})

describe('reminder repeat count and interval gating', () => {
  it('labels repeat count 0 as 只响一次 in the row and the option sheet', async () => {
    const page = await mountReminder('/devices/1/reminders/7', { ...EXISTING, repeatCount: 0 })

    const countRow = rowButton(page.host, '重复响铃次数')
    expect(countRow.textContent).toContain('只响一次')

    countRow.click()
    await flush()
    const options = [
      ...(document.querySelector('[data-slot="dialog-content"]')?.querySelectorAll('button') ?? []),
    ].map((item) => item.textContent?.trim())
    expect(options).toContain('只响一次')
    expect(options).toContain('1次')
    expect(options).not.toContain('0次')

    dialogButton('取消').click()
    await flush()
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })
})

describe('reminder interval picker', () => {
  it('selects a preset chip inline and saves the picked interval', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7')

    const card = intervalCard(page.host)
    expect(card.textContent).toContain('重复响铃间隔')
    expect(card.textContent).toContain('5分钟')
    const labels = [...card.querySelectorAll('button')].map((item) => item.textContent?.trim())
    expect(labels).toEqual(['1', '2', '3', '5', '10'])
    expect(intervalChip(page.host, '5').getAttribute('aria-pressed')).toBe('true')

    intervalChip(page.host, '3').click()
    await nextTick()
    expect(intervalChip(page.host, '3').getAttribute('aria-pressed')).toBe('true')
    expect(intervalChip(page.host, '5').getAttribute('aria-pressed')).toBe('false')
    expect(card.textContent).toContain('3分钟')

    buttonWith(page.host, '确定').click()
    await flush()
    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ repeatInterval: 3 }),
    )
    expect(showToast).toHaveBeenCalledWith('提醒已保存。')
  })

  it('keeps the chips disabled while repeat count is below 2 and re-enables at 2', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7', { ...EXISTING, repeatCount: 1 })

    const card = intervalCard(page.host)
    const chips = [...card.querySelectorAll<HTMLButtonElement>('button')]
    // SAFETY: the five chips are the only buttons in the card and share one flex row parent.
    const chipRow = chips[0]!.parentElement as HTMLElement
    expect(chips).toHaveLength(5)
    for (const chip of chips) expect(chip.hasAttribute('disabled')).toBe(true)
    expect(chipRow.classList.contains('opacity-50')).toBe(true)

    intervalChip(page.host, '10').click()
    await nextTick()
    expect(intervalChip(page.host, '5').getAttribute('aria-pressed')).toBe('true')

    rowButton(page.host, '重复响铃次数').click()
    await flush()
    dialogButton('2次').click()
    await flush()

    for (const chip of chips) expect(chip.hasAttribute('disabled')).toBe(false)
    expect(chipRow.classList.contains('opacity-50')).toBe(false)

    intervalChip(page.host, '10').click()
    await nextTick()
    expect(intervalChip(page.host, '10').getAttribute('aria-pressed')).toBe('true')

    buttonWith(page.host, '确定').click()
    await flush()
    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ repeatCount: 2, repeatInterval: 10 }),
    )
  })

  it('shows a server value outside the presets and preserves it on save', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7', { ...EXISTING, repeatInterval: 7 })

    const card = intervalCard(page.host)
    expect(card.textContent).toContain('7分钟')
    expect(card.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0)

    buttonWith(page.host, '确定').click()
    await flush()
    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ repeatInterval: 7 }),
    )
  })
})

describe('reminder press and color motion', () => {
  it('gives the save action the shared press feedback with reduced-motion neutralization', async () => {
    const page = await mountReminder('/devices/1/reminders/7')
    const save = buttonWith(page.host, '确定')

    expect(save.classList.contains('press')).toBe(true)
    expect(save.classList.contains('disabled:opacity-50')).toBe(true)
    expect(save.classList.contains('transition-transform')).toBe(false)
    expect(save.classList.contains('active:scale-[0.97]')).toBe(false)
  })

  it('gives every settings row tinted press feedback that keeps the row surface', async () => {
    const page = await mountReminder('/devices/1/reminders')
    for (const label of ['重复', '内容', '响铃时长', '重复响铃次数']) {
      const row = rowButton(page.host, label)
      expect(row.classList.contains('press-tint')).toBe(true)
      expect(row.classList.contains('panel-row')).toBe(true)
      expect(row.classList.contains('rounded-standard')).toBe(true)
      expect(row.classList.contains('bg-surface-elevated')).toBe(true)
      expect(row.classList.contains('text-body')).toBe(true)
      expect(row.classList.contains('active:bg-surface-field')).toBe(true)
      expect(row.classList.contains('nav-item')).toBe(false)
      expect(row.classList.contains('transition-colors')).toBe(false)
    }
  })

  it('fades the radio dot while option rows stay tint-only', async () => {
    const page = await mountReminder('/devices/1/reminders')
    rowButton(page.host, '重复').click()
    await flush()

    const option = dialogButton('每天')
    expect(option.classList.contains('transition-colors')).toBe(true)
    expect(option.classList.contains('duration-150')).toBe(true)
    expect(option.classList.contains('ease-[var(--ease-out)]')).toBe(true)
    expect(option.classList.contains('active:bg-surface-muted')).toBe(true)
    expect(option.classList.contains('motion-reduce:transition-none')).toBe(true)
    expect(option.classList.contains('active:scale-[0.97]')).toBe(false)

    const radio = option.querySelector<HTMLElement>('.radio')
    expect(radio?.classList.contains('radio')).toBe(true)
    expect(shortcut('radio')).toContain('transition-colors duration-150 ease-[var(--ease-out)]')
    expect(shortcut('radio')).toContain('motion-reduce:transition-none')
  })
})

describe('reminder monthly repeat', () => {
  it('creates a monthly reminder from the day picker with sorted days', async () => {
    apiMocks.createDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders')

    rowButton(page.host, '重复').click()
    await flush()
    dialogButton('每月').click()
    await flush()

    const picker = document.querySelector('[data-slot="dialog-content"]')
    expect(picker?.querySelector('[data-slot="dialog-title"]')?.textContent).toContain(
      '选择重复日期',
    )
    expect(picker?.querySelectorAll('[aria-pressed]')).toHaveLength(31)

    dialogButton('15').click()
    dialogButton('1').click()
    await nextTick()
    expect(dialogButton('1').getAttribute('aria-pressed')).toBe('true')
    expect(dialogButton('15').getAttribute('aria-pressed')).toBe('true')
    dialogButton('确认').click()
    await flush()

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(rowButton(page.host, '重复').textContent).toContain('每月 1、15 日')

    rowButton(page.host, '内容').click()
    await flush()
    typeDialogText('吃药')
    dialogButton('确认').click()
    await flush()

    buttonWith(page.host, '确定').click()
    await flush()

    expect(apiMocks.createDeviceReminder).toHaveBeenCalledWith(1, {
      time: expect.any(String),
      content: '吃药',
      repeat: 'monthly',
      repeatDays: [1, 15],
      ringDuration: 30,
      repeatCount: 3,
      repeatInterval: 5,
    })
  })

  it('pre-fills and updates the days of an existing monthly reminder', async () => {
    apiMocks.updateDeviceReminder.mockResolvedValue(undefined)
    const page = await mountReminder('/devices/1/reminders/7', MONTHLY)

    expect(rowButton(page.host, '重复').textContent).toContain('每月 15 日')

    rowButton(page.host, '重复').click()
    await flush()
    expect(dialogButton('每月').getAttribute('aria-checked')).toBe('true')

    dialogButton('每月').click()
    await flush()
    expect(dialogButton('15').getAttribute('aria-pressed')).toBe('true')
    expect(dialogButton('1').getAttribute('aria-pressed')).toBe('false')

    dialogButton('15').click()
    dialogButton('20').click()
    await nextTick()
    dialogButton('确认').click()
    await flush()

    expect(rowButton(page.host, '重复').textContent).toContain('每月 20 日')

    buttonWith(page.host, '确定').click()
    await flush()

    expect(apiMocks.updateDeviceReminder).toHaveBeenCalledWith(1, 7, {
      time: '08:00',
      content: '吃药',
      repeat: 'monthly',
      repeatDays: [20],
      ringDuration: 30,
      repeatCount: 3,
      repeatInterval: 5,
    })
  })

  it('keeps the monthly picker open until a day is selected', async () => {
    const page = await mountReminder('/devices/1/reminders')

    rowButton(page.host, '重复').click()
    await flush()
    dialogButton('每月').click()
    await flush()
    dialogButton('确认').click()
    await flush()

    const picker = document.querySelector('[data-slot="dialog-content"]')
    expect(picker).not.toBeNull()
    expect(picker?.querySelector('[role="alert"]')?.textContent).toContain('请至少选择一天')
    expect(rowButton(page.host, '重复').textContent).toContain('只响一次')

    dialogButton('31').click()
    await nextTick()
    expect(picker?.querySelector('[role="alert"]')).toBeNull()
    dialogButton('确认').click()
    await flush()

    expect(rowButton(page.host, '重复').textContent).toContain('每月 31 日')
  })

  it('keeps the previous repeat when the monthly picker is cancelled', async () => {
    const page = await mountReminder('/devices/1/reminders')

    rowButton(page.host, '重复').click()
    await flush()
    dialogButton('每月').click()
    await flush()
    dialogButton('15').click()
    dialogButton('取消').click()
    await flush()

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(rowButton(page.host, '重复').textContent).toContain('只响一次')
  })
})
