// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbLocationShared, WL_IDbMsgData } from '@vois/weila-sdk-core'
import { createWeilaUi } from '@vois/weila-sdk-ui/i18n'
import { createApp, h } from 'vue'
import type { ChatLocation } from '~/weila/chat-location'
import ChatLocationBubble from './ChatLocationBubble.vue'

vi.mock('@vois/weila-sdk-core', async () => {
  const { createWeilaSdkCoreMock } = await import('~/test/weila-sdk-core-mock')
  return createWeilaSdkCoreMock()
})

let active: { app: ReturnType<typeof createApp>; host: HTMLElement } | null = null

afterEach(() => {
  active?.app.unmount()
  active?.host.remove()
  active = null
})

function locationMessage(location: WL_IDbLocationShared): WL_IDbMsgData {
  return {
    combo_id: 'l1',
    senderId: 7,
    sessionId: '9001',
    sessionType: 1,
    msgId: 1,
    created: 1700000000000,
    autoReply: 0,
    status: 1,
    msgType: 5,
    location,
  }
}

function mountLocationBubble(
  location: WL_IDbLocationShared,
  self = false,
  onPreviewLocation?: (location: ChatLocation) => void,
): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatLocationBubble, { message: locationMessage(location), self, onPreviewLocation }),
  })
  app.use(createWeilaUi({ locale: 'en' }))
  app.mount(host)
  active = { app, host }
  return host
}

describe('ChatLocationBubble', () => {
  it('renders the static map, name, and address', () => {
    const host = mountLocationBubble({
      locationType: 'gcj02',
      latitude: 30.274085,
      longitude: 120.15507,
      name: 'West Lake',
      address: 'Hangzhou',
      mapUrl: 'http://maps.test/static.png',
    })

    const image = host.querySelector('img')
    expect(image?.getAttribute('src')).toBe('https://maps.test/static.png')
    expect(host.textContent).toContain('West Lake')
    expect(host.textContent).toContain('Hangzhou')
    const button = host.querySelector('button')
    expect(button?.className).toContain('max-w-[240px]')
    expect(button?.className).toContain('transition-transform')
    expect(button?.className).toContain('active:scale-[0.97]')
    expect(button?.className).toContain('motion-reduce:transition-none')
    expect(button?.className).toContain('select-none')
    expect(button?.className).toContain('[-webkit-touch-callout:none]')
  })

  it('falls back to the title when the name is missing', () => {
    const host = mountLocationBubble({
      locationType: 'gcj02',
      latitude: 30,
      longitude: 120,
      title: 'School gate',
      address: '1 School Road',
    })

    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toContain('School gate')
    expect(host.textContent).toContain('1 School Road')
  })

  it('emits the location object on click', () => {
    let previewed: ChatLocation | null = null
    const host = mountLocationBubble(
      {
        locationType: 'gcj02',
        latitude: 30.274085,
        longitude: 120.15507,
        name: 'West Lake',
        address: 'Hangzhou',
        mapUrl: 'http://maps.test/static.png',
      },
      false,
      (location) => (previewed = location),
    )

    host.querySelector('button')?.click()

    expect(previewed).toEqual({
      latitude: 30.274085,
      longitude: 120.15507,
      name: 'West Lake',
      address: 'Hangzhou',
      mapUrl: 'http://maps.test/static.png',
    })
  })

  it('emits nothing when the coordinates are out of range', () => {
    let previewed: ChatLocation | null = null
    const host = mountLocationBubble(
      { locationType: 'gcj02', latitude: 123, longitude: 120, name: 'Nowhere', address: '' },
      false,
      (location) => (previewed = location),
    )

    host.querySelector('button')?.click()

    expect(previewed).toBeNull()
  })

  it('shows the view-location label when the payload has no details or map', () => {
    const host = mountLocationBubble({ locationType: 'gcj02', latitude: 30, longitude: 120 })

    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toContain('View location')
  })
})
