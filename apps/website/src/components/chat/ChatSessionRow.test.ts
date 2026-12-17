// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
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

    button.dispatchEvent(new Event('pointerdown'))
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

    button.dispatchEvent(new Event('pointerdown'))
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

    rowButton().dispatchEvent(new Event('pointerdown'))
    await longPress()
    rowButton().dispatchEvent(new Event('pointerup'))
    await flush()

    expect(deleted).toBe(0)
  })
})
