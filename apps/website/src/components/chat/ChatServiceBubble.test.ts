// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbMsgData, WL_IDbServicePayload } from '@vois/weila-sdk-core'
import { createWeilaUi } from '@vois/weila-sdk-ui/i18n'
import { createApp, h, nextTick } from 'vue'
import type { ChatPreviewMedia } from './chat-preview'
import type { ChatLocation } from '~/weila/chat-location'
import ChatServiceBubble from './ChatServiceBubble.vue'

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

function serviceMessage(servicePayload: WL_IDbServicePayload): WL_IDbMsgData {
  return {
    combo_id: 's1',
    senderId: 7,
    sessionId: '9001',
    sessionType: 1,
    msgId: 1,
    created: 1700000000000,
    autoReply: 0,
    status: 1,
    msgType: 8,
    servicePayload,
  }
}

interface ServiceBubbleProps {
  servicePayload: WL_IDbServicePayload
  self?: boolean
  locale?: string
  onPreviewMedia?: (media: ChatPreviewMedia) => void
  onPreviewLocation?: (location: ChatLocation) => void
}

function mountServiceBubble(props: ServiceBubbleProps): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatServiceBubble, {
        message: serviceMessage(props.servicePayload),
        self: props.self,
        onPreviewMedia: props.onPreviewMedia,
        onPreviewLocation: props.onPreviewLocation,
      }),
  })
  app.use(createWeilaUi({ locale: props.locale ?? 'en' }))
  app.mount(host)
  active = { app, host }
  return host
}

describe('ChatServiceBubble', () => {
  it('renders a qrcode thumbnail with name and description and emits the raw image url', () => {
    let previewed: ChatPreviewMedia | null = null
    const host = mountServiceBubble({
      servicePayload: {
        type: 'qrcode',
        url: 'http://uploads.test/qr.png',
        name: 'Office QR',
        desc: 'Scan to join',
      },
      onPreviewMedia: (media) => (previewed = media),
    })

    const image = host.querySelector('img')
    expect(image?.getAttribute('src')).toBe('https://uploads.test/qr.png?x-oss-process=style/hw320')
    expect(image?.getAttribute('alt')).toBe('QR code')
    expect(image?.classList.contains('press')).toBe(true)
    expect(image?.className).toContain('h-40')
    expect(image?.className).toContain('w-40')
    expect(image?.className).toContain('max-w-full')
    expect(image?.className).toContain('object-contain')
    expect(host.firstElementChild?.className).toContain('break-words')
    expect(host.firstElementChild?.className).not.toContain('break-all')
    expect(host.textContent).toContain('Office QR')
    expect(host.textContent).toContain('Scan to join')

    image?.click()
    expect(previewed).toEqual({ kind: 'image', url: 'http://uploads.test/qr.png' })
  })

  it('falls back to the image failure label for a broken qrcode thumbnail', async () => {
    let previewed: ChatPreviewMedia | null = null
    const host = mountServiceBubble({
      servicePayload: { type: 'qrcode', url: 'http://uploads.test/qr.png' },
      onPreviewMedia: (media) => (previewed = media),
    })

    host.querySelector('img')?.dispatchEvent(new Event('error'))
    await nextTick()

    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toContain('Image failed to load')

    const fallback = host.querySelector('button')
    expect(fallback?.classList.contains('press')).toBe(true)
    expect(fallback?.className).toContain('h-40')
    expect(fallback?.className).toContain('w-40')
    expect(fallback?.className).toContain('max-w-full')
    expect(fallback?.className).toContain('items-center')
    expect(fallback?.className).toContain('justify-center')

    fallback?.click()
    expect(previewed).toEqual({ kind: 'image', url: 'http://uploads.test/qr.png' })
  })

  it('lists joined members and falls back to the user id for empty nicks', () => {
    const host = mountServiceBubble({
      servicePayload: {
        type: 'session-member-change',
        action: 'join',
        members: [
          { userId: 11, nick: 'Alice' },
          { userId: 22, nick: '' },
        ],
      },
    })

    expect(host.textContent).toContain('Alice, 22 joined the session')
  })

  it('lists exited members with the Chinese separator for the default locale', () => {
    const host = mountServiceBubble({
      servicePayload: {
        type: 'session-member-change',
        action: 'exit',
        members: [
          { userId: 11, nick: 'Alice' },
          { userId: 22, nick: 'Bob' },
        ],
      },
      locale: 'zh-CN',
    })

    expect(host.textContent).toContain('Alice、Bob 离开了会话')
  })

  it('renders the group-destroy notice', () => {
    const host = mountServiceBubble({ servicePayload: { type: 'group-destroy' } })

    expect(host.textContent).toContain('Group dissolved')
  })

  it('renders an alarm-power payload without a view-location button', () => {
    const host = mountServiceBubble({
      servicePayload: {
        type: 'alarm-power',
        userNick: 'Bob',
        userNumber: '13800001111',
        info: 'Battery at 5%',
      },
    })

    expect(host.textContent).toContain('Device battery alarm')
    expect(host.textContent).toContain('Bob (13800001111)')
    expect(host.textContent).toContain('Battery at 5%')
    expect(host.querySelector('button')).toBeNull()
  })

  it('renders an alarm-geofence transition and emits the alarm location', () => {
    let previewed: ChatLocation | null = null
    const host = mountServiceBubble({
      servicePayload: {
        type: 'alarm-geofence',
        userNick: 'Bob',
        latitude: 30.274085,
        longitude: 120.15507,
        transitionType: 2,
        address: 'Hangzhou',
      },
      onPreviewLocation: (location) => (previewed = location),
    })

    expect(host.textContent).toContain('Device geofence alarm')
    expect(host.textContent).toContain('Bob')
    expect(host.textContent).toContain('Left geofence · Hangzhou')

    const button = host.querySelector('button')
    expect(button?.textContent?.trim()).toBe('View location')
    expect(button?.classList.contains('press')).toBe(true)
    button?.click()
    expect(previewed).toEqual({
      latitude: 30.274085,
      longitude: 120.15507,
      name: 'Hangzhou',
      address: 'Hangzhou',
    })
  })

  it('renders an alarm-sos payload with info and address and emits its location', () => {
    let previewed: ChatLocation | null = null
    const host = mountServiceBubble({
      servicePayload: {
        type: 'alarm-sos',
        userNumber: '13800001111',
        info: 'SOS pressed',
        address: 'West Lake',
        latitude: 30.27,
        longitude: 120.15,
      },
      onPreviewLocation: (location) => (previewed = location),
    })

    expect(host.textContent).toContain('Device SOS alarm')
    expect(host.textContent).toContain('13800001111')
    expect(host.textContent).toContain('SOS pressed · West Lake')

    host.querySelector('button')?.click()
    expect(previewed).toEqual({
      latitude: 30.27,
      longitude: 120.15,
      name: 'West Lake',
      address: 'West Lake',
    })
  })

  it('hides the view-location button when the alarm coordinates are invalid or missing', () => {
    const host = mountServiceBubble({
      servicePayload: { type: 'alarm-geofence', latitude: 123, longitude: 120, address: 'Nowhere' },
    })

    expect(host.querySelector('button')).toBeNull()

    mountServiceBubble({ servicePayload: { type: 'alarm-sos', info: 'SOS pressed' } })
    expect(active?.host.querySelector('button')).toBeNull()
  })

  it('renders the unsupported label for unknown service payloads', () => {
    const host = mountServiceBubble({ servicePayload: { type: 'unknown', raw: '{}' } })

    expect(host.textContent).toContain('[Unsupported message type]')
  })
})
