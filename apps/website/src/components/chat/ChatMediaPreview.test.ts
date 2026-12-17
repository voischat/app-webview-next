// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import type { ChatPreviewState } from './chat-preview'
import ChatMediaPreview from './ChatMediaPreview.vue'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: { en: { chat: { closePreview: 'Close preview' } } },
  })
}

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function mountPreview(state: ChatPreviewState, onClose?: () => void): void {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(ChatMediaPreview, { state, onClose }) })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
}

function dialog(): HTMLElement {
  const element = document.body.querySelector<HTMLElement>('[role="dialog"]')
  if (!element) throw new Error('preview dialog is missing')
  return element
}

describe('ChatMediaPreview', () => {
  it('renders an image at its full display url and closes only from the backdrop', () => {
    let closed = 0
    mountPreview({ kind: 'image', url: 'http://uploads.test/photo.jpg' }, () => (closed += 1))

    const image = dialog().querySelector('img')
    expect(image?.getAttribute('src')).toBe('https://uploads.test/photo.jpg')
    expect(dialog().querySelector('video')).toBeNull()

    image?.click()
    expect(closed).toBe(0)

    dialog().click()
    expect(closed).toBe(1)
  })

  it('renders a playable video and stops it by closing', () => {
    let closed = 0
    mountPreview({ kind: 'video', url: 'http://uploads.test/clip.mp4' }, () => (closed += 1))

    const video = dialog().querySelector('video')
    expect(video?.getAttribute('src')).toBe('https://uploads.test/clip.mp4')
    expect(video?.hasAttribute('controls')).toBe(true)
    expect(video?.hasAttribute('autoplay')).toBe(true)
    expect(video?.hasAttribute('playsinline')).toBe(true)

    dialog().querySelector<HTMLButtonElement>('button')?.click()
    expect(closed).toBe(1)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(closed).toBe(2)

    active?.app.unmount()
    active?.host.remove()
    active = null
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('renders a location with its map, name, address, and coordinates', () => {
    let closed = 0
    mountPreview(
      {
        kind: 'location',
        location: {
          latitude: 30.274085,
          longitude: 120.15507,
          name: 'West Lake',
          address: 'Hangzhou',
          mapUrl: 'http://maps.test/static.png',
        },
      },
      () => (closed += 1),
    )

    const panel = dialog().querySelector('div')
    const map = panel?.querySelector('img')
    expect(map?.getAttribute('src')).toBe('https://maps.test/static.png')
    expect(panel?.textContent).toContain('West Lake')
    expect(panel?.textContent).toContain('Hangzhou')
    expect(panel?.textContent).toContain('30.274085, 120.15507')

    panel?.click()
    expect(closed).toBe(0)

    dialog().click()
    expect(closed).toBe(1)
  })

  it('renders location details without a map when the payload has no map url', () => {
    mountPreview({
      kind: 'location',
      location: { latitude: 30, longitude: 120, name: 'Gate', address: '1 Road' },
    })

    expect(dialog().querySelector('img')).toBeNull()
    expect(dialog().textContent).toContain('Gate')
    expect(dialog().textContent).toContain('1 Road')
    expect(dialog().textContent).toContain('30, 120')
  })
})
