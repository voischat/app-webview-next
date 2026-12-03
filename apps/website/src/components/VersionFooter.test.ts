// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import VersionFooter from './VersionFooter.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: { home: { version: 'Version {version}' } },
    },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountFooter(version: string): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(VersionFooter, { version }) })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  const bar = host.querySelector<HTMLElement>('footer')
  if (!bar) throw new Error('footer bar is missing')
  return bar
}

describe('VersionFooter', () => {
  it('labels the manifest version as the release tag', () => {
    const bar = mountFooter('0.12.18')

    expect(bar.textContent?.trim()).toBe('Version v0.12.18')
  })

  it('keeps the elevated surface and the smallest text size', () => {
    const bar = mountFooter('0.12.18')

    expect(bar.classList.contains('bg-surface-elevated')).toBe(true)
    expect(bar.querySelector('p')?.classList.contains('text-small')).toBe(true)
    expect(bar.classList.contains('fixed')).toBe(true)
    expect(bar.classList.contains('inset-x-0')).toBe(true)
    expect(bar.classList.contains('bottom-0')).toBe(true)
    expect(bar.classList.contains('items-center')).toBe(true)
    expect(bar.classList.contains('justify-center')).toBe(true)
    expect(bar.classList.contains('pt-2')).toBe(true)
    expect(bar.classList.contains('pb-[env(safe-area-inset-bottom,0px)]')).toBe(true)
    expect(bar.classList.contains('h-[var(--version-footer-height)]')).toBe(false)
  })
})
