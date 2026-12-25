// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import ChatSessionRow from './ChatSessionRow.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        chat: { invalidBadge: 'Unavailable' },
      },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))
const longPress = () => new Promise<void>((resolve) => setTimeout(resolve, 650))

interface RowProps {
  avatar?: string | null
  deleting?: boolean
  invalid?: boolean
  name: string
  preview: string
  time: string
  unread?: number
  onClick?: () => void
  onDelete?: () => void
}

function mountRow(props: RowProps): void {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatSessionRow, {
        ...props,
        onClick: props.onClick,
        onDelete: props.onDelete,
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
}

function rowButton(): HTMLButtonElement {
  const button = active?.host.querySelector('button')
  if (!button) throw new Error('row button is missing')
  return button
}

function pointerDown(isPrimary = true): PointerEvent {
  return new PointerEvent('pointerdown', { bubbles: true, isPrimary })
}

function rowText(): string {
  return rowButton().textContent ?? ''
}

describe('ChatSessionRow', () => {
  it('renders the name, preview, and time', () => {
    mountRow({ name: 'Watch', preview: 'Where are you?', time: '12:02' })

    expect(rowText()).toContain('Watch')
    expect(rowText()).toContain('Where are you?')
    expect(rowText()).toContain('12:02')
  })

  it('renders the unread badge and caps it at 99+', () => {
    mountRow({ name: 'Watch', preview: '', time: '', unread: 7 })
    expect(rowText()).toContain('7')

    mountRow({ name: 'Watch', preview: '', time: '', unread: 120 })
    expect(rowText()).toContain('99+')
  })

  it('omits the badge when there is nothing unread', () => {
    mountRow({ name: 'Watch', preview: '', time: '', unread: 0 })

    expect(active?.host.querySelector('.bg-chat-accent')).toBeNull()
  })

  it('shows the invalid badge with degraded styling', () => {
    mountRow({ name: 'Watch', preview: '', time: '', invalid: true })

    expect(rowText()).toContain('Unavailable')
    expect(rowButton().className).toContain('opacity-60')
  })

  it('emits click for a short press', async () => {
    let clicked = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      onClick: () => (clicked += 1),
    })

    rowButton().click()
    await flush()

    expect(clicked).toBe(1)
  })

  it('emits delete after a long press and suppresses the follow-up click', async () => {
    let clicked = 0
    let deleted = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      onClick: () => (clicked += 1),
      onDelete: () => (deleted += 1),
    })
    const button = rowButton()

    button.dispatchEvent(pointerDown())
    await longPress()
    button.dispatchEvent(new Event('pointerup'))
    button.click()
    await flush()

    expect(deleted).toBe(1)
    expect(clicked).toBe(0)
  })

  it('does not emit delete for a short press', async () => {
    let clicked = 0
    let deleted = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      onClick: () => (clicked += 1),
      onDelete: () => (deleted += 1),
    })
    const button = rowButton()

    button.dispatchEvent(pointerDown())
    button.dispatchEvent(new Event('pointerup'))
    button.click()
    await flush()

    expect(deleted).toBe(0)
    expect(clicked).toBe(1)
  })

  it('blocks a new long press while the session is deleting', async () => {
    let deleted = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      deleting: true,
      onDelete: () => (deleted += 1),
    })

    rowButton().dispatchEvent(pointerDown())
    await longPress()
    rowButton().dispatchEvent(new Event('pointerup'))
    await flush()

    expect(deleted).toBe(0)
  })

  it('ignores a second pointer while a hold is pending so no delete timer is orphaned', async () => {
    let clicked = 0
    let deleted = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      onClick: () => (clicked += 1),
      onDelete: () => (deleted += 1),
    })
    const button = rowButton()

    button.dispatchEvent(pointerDown(true))
    button.dispatchEvent(pointerDown(false))
    button.dispatchEvent(new Event('pointerup'))
    await longPress()

    expect(deleted).toBe(0)
    expect(clicked).toBe(0)
  })

  it('does not start a hold from a non-primary pointer', async () => {
    let deleted = 0
    mountRow({
      name: 'Watch',
      preview: '',
      time: '',
      onDelete: () => (deleted += 1),
    })
    const button = rowButton()

    button.dispatchEvent(pointerDown(false))
    await longPress()

    expect(deleted).toBe(0)
  })

  it('shows the hold progress while pressing and resets it on release', async () => {
    mountRow({ name: 'Watch', preview: '', time: '' })
    const button = rowButton()
    const progress = () => button.querySelector('.chat-session-hold')

    expect(progress()).not.toBeNull()
    expect(progress()?.classList.contains('chat-session-hold-active')).toBe(false)

    button.dispatchEvent(pointerDown(true))
    await nextTick()
    expect(progress()?.classList.contains('chat-session-hold-active')).toBe(true)

    button.dispatchEvent(new Event('pointerup'))
    await nextTick()
    expect(progress()?.classList.contains('chat-session-hold-active')).toBe(false)
  })

  it('keeps time and unread digits tabular and suppresses selection', () => {
    mountRow({ name: 'Watch', preview: 'Hi', time: '12:02', unread: 7 })
    const button = rowButton()
    expect(button.className).toContain('select-none')

    const spans = [...button.querySelectorAll('span')]
    const time = spans.find((span) => span.textContent?.trim() === '12:02')
    const unread = spans.find((span) => span.textContent?.trim() === '7')
    expect(time?.className).toContain('tabular-nums')
    expect(unread?.className).toContain('tabular-nums')
  })
})
