// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import RemindersPage from './index.vue'

const apiMocks = vi.hoisted(() => ({
  getDeviceReminders: vi.fn(),
  removeDeviceReminder: vi.fn(),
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
  apiMocks.getDeviceReminders.mockReset()
  apiMocks.removeDeviceReminder.mockReset()
  showToast.mockReset()
})

const reminderFixture = {
  reminderId: 7,
  time: '08:00',
  content: '吃药',
  repeat: 'once',
  repeatDays: [],
  ringDuration: 30,
  repeatCount: 3,
  repeatInterval: 5,
}

async function mountReminders() {
  apiMocks.getDeviceReminders.mockResolvedValue([reminderFixture])
  mounted = await mountPage(RemindersPage, {
    path: '/devices/:id/reminders',
    url: '/devices/1/reminders',
    locale: 'zh-CN',
  })
  await flush()
  return mounted
}

function swipeButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="删除提醒"]')
  if (!button) throw new Error('swipe delete button is missing')
  return button
}

function rowButton(host: HTMLElement): HTMLButtonElement {
  const button = [...host.querySelectorAll<HTMLButtonElement>('button')].find((item) =>
    item.textContent?.includes('08:00'),
  )
  if (!button) throw new Error('reminder row is missing')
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

describe('reminders list swipe delete', () => {
  it('keeps the row tap navigation when the row is closed', async () => {
    const page = await mountReminders()

    rowButton(page.host).click()
    await flush()

    expect(page.router.currentRoute.value.path).toBe('/devices/1/reminders/7')
  })

  it('opens the same confirm modal and deletes through the swipe action', async () => {
    const page = await mountReminders()

    swipeButton(page.host).click()
    await flush()

    expect(dialogContent().textContent).toContain('删除提醒')
    expect(dialogContent().textContent).toContain('确定要删除该提醒吗？')

    modalButton('确认').click()
    await flush()
    await flush()

    expect(apiMocks.removeDeviceReminder).toHaveBeenCalledWith(1, 7)
    expect(showToast).toHaveBeenCalledWith('提醒已删除。')
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
  })

  it('shows the network fallback inside the modal when deletion fails', async () => {
    const page = await mountReminders()
    apiMocks.removeDeviceReminder.mockRejectedValue(new TypeError('Failed to fetch'))

    swipeButton(page.host).click()
    await flush()
    modalButton('确认').click()
    await flush()
    await flush()

    expect(dialogContent().textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogContent().textContent).not.toContain('Failed to fetch')
  })

  it('keeps the repeat-rule line on one line with truncate', async () => {
    apiMocks.getDeviceReminders.mockResolvedValue([
      { ...reminderFixture, repeat: 'custom', repeatDays: [1, 2, 3, 4, 5, 6, 7] },
    ])
    mounted = await mountPage(RemindersPage, {
      path: '/devices/:id/reminders',
      url: '/devices/1/reminders',
      locale: 'zh-CN',
    })
    await flush()

    const ruleLine = [...mounted.host.querySelectorAll('span')].find((item) =>
      item.textContent?.includes('周一'),
    )
    if (!ruleLine) throw new Error('repeat-rule line is missing')
    expect(ruleLine.classList.contains('truncate')).toBe(true)
  })
})
