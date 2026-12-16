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
        chat: { ariaDeleteSession: 'Delete session', invalidBadge: 'Unavailable' },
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

interface RowProps {
  avatar?: string | null
  deleting?: boolean
  invalid?: boolean
  name: string
  preview: string
  time: string
  typeName: string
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

function buttons(): HTMLButtonElement[] {
  return Array.from(active?.host.querySelectorAll('button') ?? [])
}

function rowText(): string {
  return buttons()[0]?.textContent ?? ''
}

describe('ChatSessionRow', () => {
  it('renders the name, type label, preview, and time', () => {
    mountRow({ name: 'Watch', typeName: 'Device', preview: 'Where are you?', time: '5m ago' })

    expect(rowText()).toContain('Watch')
    expect(rowText()).toContain('Device')
    expect(rowText()).toContain('Where are you?')
    expect(rowText()).toContain('5m ago')
  })

  it('shows the invalid badge with degraded styling', () => {
    mountRow({ name: 'Watch', typeName: 'Device', preview: '', time: '', invalid: true })

    expect(rowText()).toContain('Unavailable')
    expect(active?.host.querySelector('div')?.className).toContain('opacity-60')
  })

  it('hides the invalid badge and degraded styling for valid sessions', () => {
    mountRow({ name: 'Watch', typeName: 'Device', preview: '', time: '', invalid: false })

    expect(rowText()).not.toContain('Unavailable')
    expect(active?.host.querySelector('div')?.className).not.toContain('opacity-60')
  })

  it('emits click from the main row button', async () => {
    let clicked = 0
    mountRow({
      name: 'Watch',
      typeName: 'Device',
      preview: '',
      time: '',
      onClick: () => (clicked += 1),
    })

    buttons()[0]?.click()
    await flush()

    expect(clicked).toBe(1)
  })

  it('emits delete from the trailing affordance and disables it while deleting', async () => {
    let deleted = 0
    mountRow({
      name: 'Watch',
      typeName: 'Device',
      preview: '',
      time: '',
      deleting: true,
      onDelete: () => (deleted += 1),
    })

    const deleteButton = buttons()[1]
    expect(deleteButton?.disabled).toBe(true)

    deleteButton?.click()
    await flush()
    expect(deleted).toBe(0)
  })

  it('enables the delete affordance when not deleting', () => {
    mountRow({ name: 'Watch', typeName: 'Device', preview: '', time: '', deleting: false })

    expect(buttons()[1]?.disabled).toBe(false)
  })
})
