// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import DeviceListItem from './DeviceListItem.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        device: { online: 'Online', offline: 'Offline', battery: 'Battery', charging: 'Charging' },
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

function mountItem(props: { name: string; online: boolean; battery?: number }): void {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(DeviceListItem, props) })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
}

function rowButton(): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>('li > button')
  if (!button) throw new Error('row button is missing')
  return button
}

function rowText(): string {
  return rowButton().textContent ?? ''
}

function teenyIcons(): string[] {
  return Array.from(document.querySelectorAll('[class*="i-teenyicons-"]')).flatMap((el) =>
    (el.getAttribute('class') ?? '').split(/\s+/).filter((cls) => cls.startsWith('i-teenyicons-')),
  )
}

describe('DeviceListItem', () => {
  it('labels an online device', async () => {
    mountItem({ name: 'Watch', online: true })
    await flush()

    expect(rowText()).toContain('Online')
    expect(rowText()).not.toContain('Offline')
  })

  it('labels an offline device', async () => {
    mountItem({ name: 'Watch', online: false })
    await flush()

    expect(rowText()).toContain('Offline')
    expect(rowText()).not.toContain('Online')
  })

  it('shows the charge icon and the charging label instead of a percentage above 100', async () => {
    mountItem({ name: 'Watch', online: true, battery: 150 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-charge-outline'])
    expect(rowText()).toContain('Charging')
    expect(rowText()).not.toContain('%')
  })

  it('shows a three-bar battery icon for a 60% level reading', async () => {
    mountItem({ name: 'Watch', online: true, battery: 60 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-3-outline'])
    expect(rowText()).toContain('60%')
    expect(rowText()).not.toContain('Charging')
  })

  it('shows a one-bar battery icon at the 20% band boundary', async () => {
    mountItem({ name: 'Watch', online: true, battery: 20 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-1-outline'])
    expect(rowText()).toContain('20%')
  })

  it('shows a five-bar battery icon at the 100% band boundary', async () => {
    mountItem({ name: 'Watch', online: true, battery: 100 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-5-outline'])
    expect(rowText()).toContain('100%')
  })

  it('shows neither an icon nor a percentage for an expired reading', async () => {
    mountItem({ name: 'Watch', online: true, battery: 0 })
    await flush()

    expect(teenyIcons()).toEqual([])
    expect(rowText()).not.toContain('%')
    expect(rowText()).not.toContain('Charging')
  })
})
