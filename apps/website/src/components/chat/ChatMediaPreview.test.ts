// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vite-plus/test'
import type { ShallowRef } from 'vue'
import { createApp, h, nextTick, shallowRef } from 'vue'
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

function mountPreview(
  state: ChatPreviewState | null,
  onClose?: () => void,
): ShallowRef<ChatPreviewState | null> {
  const host = document.createElement('div')
  document.body.append(host)
  const current = shallowRef<ChatPreviewState | null>(state)
  const app = createApp({
    render: () => h(ChatMediaPreview, { state: current.value, onClose }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return current
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 100))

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
    expect(panel?.className).toContain('max-h-[calc(var(--app-height,100vh)-2rem)]')
    expect(panel?.className).toContain('overflow-y-auto')
    const detailRows = [...(panel?.querySelectorAll('.space-y-1 > div') ?? [])]
    expect(detailRows.length).toBe(3)
    expect(detailRows.every((row) => row.className.includes('break-words'))).toBe(true)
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

  it('stays mounted without a dialog until a preview state is set', async () => {
    const preview = mountPreview(null)

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()

    preview.value = { kind: 'image', url: 'http://uploads.test/photo.jpg' }
    await nextTick()

    expect(dialog().querySelector('img')?.getAttribute('src')).toBe(
      'https://uploads.test/photo.jpg',
    )
  })

  it('plays the leave transition before removing the dialog', async () => {
    const preview = mountPreview({ kind: 'image', url: 'http://uploads.test/photo.jpg' })

    preview.value = null
    await nextTick()

    const leaving = document.body.querySelector<HTMLElement>('[role="dialog"]')
    expect(leaving).not.toBeNull()
    expect(leaving?.className).toContain('chat-preview-leave-active')

    await flush()
    await nextTick()

    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })

  it('ignores Escape while no preview is shown', () => {
    let closed = 0
    mountPreview(null, () => (closed += 1))

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    expect(closed).toBe(0)
  })
})
