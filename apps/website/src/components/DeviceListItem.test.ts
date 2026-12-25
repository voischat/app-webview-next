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

function mountItem(props: {
  name: string
  userNum?: string
  product?: string
  online: boolean
  battery?: number
}): void {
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

function batterySpan(): HTMLElement {
  const icon = document.querySelector<HTMLElement>('[class*="i-teenyicons-"]')
  const span = icon?.parentElement ?? null
  if (!span) throw new Error('battery span is missing')
  return span
}

function secondaryRow(): HTMLElement | null {
  return rowButton().querySelector<HTMLElement>('.mt-1')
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

  it('shows the charge icon and the charging label above 100', async () => {
    mountItem({ name: 'Watch', online: true, battery: 150 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-charge-outline'])
    expect(rowText()).toContain('Charging')
    expect(rowText()).not.toContain('%')
  })

  it('shows a three-bar battery icon for a 60 level reading without a percentage', async () => {
    mountItem({ name: 'Watch', online: true, battery: 60 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-3-outline'])
    expect(rowText()).not.toContain('%')
    expect(rowText()).not.toContain('Charging')
  })

  it('shows a one-bar battery icon at the 20 band boundary', async () => {
    mountItem({ name: 'Watch', online: true, battery: 20 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-1-outline'])
    expect(rowText()).not.toContain('%')
  })

  it('shows a five-bar battery icon at the 100 band boundary', async () => {
    mountItem({ name: 'Watch', online: true, battery: 100 })
    await flush()

    expect(teenyIcons()).toEqual(['i-teenyicons-battery-5-outline'])
    expect(rowText()).not.toContain('%')
  })

  it('shows neither an icon nor a percentage for an expired reading', async () => {
    mountItem({ name: 'Watch', online: true, battery: 0 })
    await flush()

    expect(teenyIcons()).toEqual([])
    expect(rowText()).not.toContain('%')
    expect(rowText()).not.toContain('Charging')
  })

  it('trims the nick', async () => {
    mountItem({ name: '  Watch  ', userNum: 'WL-1001', online: true })
    await flush()

    expect(rowText()).toContain('Watch')
    expect(rowText()).not.toContain('  Watch')
  })

  it('falls back to the user number when the nick is blank', async () => {
    mountItem({ name: '   ', userNum: 'WL-1001', online: true })
    await flush()

    expect(rowText()).toContain('WL-1001')
  })

  it('fades the pressed row with a color transition', async () => {
    mountItem({ name: 'Watch', online: true })
    await flush()

    const classes = rowButton().className.split(/\s+/)
    expect(classes).toContain('transition-colors')
    expect(classes).toContain('active:bg-surface-field')
  })

  it('omits the product and battery row when both are absent', async () => {
    mountItem({ name: 'Watch', online: true })
    await flush()

    expect(secondaryRow()).toBeNull()
  })

  it('keeps the battery row without a leading margin when the product is missing', async () => {
    mountItem({ name: 'Watch', online: true, battery: 60 })
    await flush()

    expect(secondaryRow()).not.toBeNull()
    expect(batterySpan().className.split(/\s+/)).not.toContain('ml-2')
  })

  it('keeps a gap between the product and the battery when both are present', async () => {
    mountItem({ name: 'Watch', online: true, product: 'Watch Fit', battery: 60 })
    await flush()

    expect(rowText()).toContain('Watch Fit')
    expect(batterySpan().className.split(/\s+/)).toContain('ml-2')
  })
})
