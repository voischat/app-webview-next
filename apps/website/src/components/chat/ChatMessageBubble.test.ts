// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { translateWeilaUi } from '@vois/weila-sdk-ui/i18n'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import type { ChatLocation } from '~/weila/chat-location'
import type { ChatPreviewMedia } from './chat-preview'
import ChatMessageBubble from './ChatMessageBubble.vue'

vi.mock('@vois/weila-sdk-core', async () => {
  const { createWeilaSdkCoreMock } = await import('~/test/weila-sdk-core-mock')
  return createWeilaSdkCoreMock()
})

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        chat: {
          audioPlay: 'Play voice message',
          audioPause: 'Pause voice message',
          newMessage: 'New',
        },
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

function textMessage(senderId: number, text: string, status: 1 | 5 = 1): WL_IDbMsgData {
  return {
    combo_id: 'm1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 1,
    created: Date.now(),
    autoReply: 0,
    status,
    msgType: 0,
    textData: text,
  }
}

function audioMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 'a1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 2,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 1,
    audioData: { frameCount: 50 },
  }
}

function pttMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 'p1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 5,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 7,
    pttData: {
      seq: 0,
      seqInPackage: 0,
      sourceType: 0,
      frameCount: 100,
      mark: 0,
      data: new Uint8Array([1, 2]),
    },
  }
}

function imageMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 'i1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 3,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 2,
    fileInfo: { fileSize: 10, fileName: 'photo.jpg', fileUrl: 'https://uploads.test/photo.jpg' },
  }
}

function locationMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 'l1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 4,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 5,
    location: {
      locationType: 'gcj02',
      latitude: 30,
      longitude: 120,
      title: 'School gate',
      address: '1 School Road',
    },
  }
}

function unknownMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 'u1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 6,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 11,
  }
}

function serviceMessage(senderId: number): WL_IDbMsgData {
  return {
    combo_id: 's1',
    senderId,
    sessionId: '9001',
    sessionType: 1,
    msgId: 7,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 8,
    servicePayload: {
      type: 'alarm-sos',
      userNick: 'Bob',
      latitude: 30,
      longitude: 120,
      address: 'West Lake',
      info: 'SOS pressed',
    },
  }
}

interface BubbleProps {
  message: WL_IDbMsgData
  paused?: boolean
  playing?: boolean
  progressMs?: number | null
  self?: boolean
  senderAvatar?: string | null
  senderName?: string
  showNewLabel?: boolean
  showSender?: boolean
  onPlay?: (message: WL_IDbMsgData) => void
  onPreviewMedia?: (media: ChatPreviewMedia) => void
  onPreviewLocation?: (location: ChatLocation) => void
}

function mountBubble(props: BubbleProps): void {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatMessageBubble, {
        ...props,
        onPlay: props.onPlay,
        onPreviewMedia: props.onPreviewMedia,
        onPreviewLocation: props.onPreviewLocation,
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
}

describe('ChatMessageBubble', () => {
  it('renders text messages without a sender for individual sessions', () => {
    mountBubble({ message: textMessage(2, 'hello there'), senderName: 'Alice' })

    expect(active?.host.textContent).toContain('hello there')
    expect(active?.host.textContent).not.toContain('Alice')
    expect(active?.host.querySelector('li')?.className).toContain('justify-start')
  })

  it('renders an all-emoji text message at the large emoji size', () => {
    for (const text of ['👍', '🤣👍', '1️⃣']) {
      mountBubble({ message: textMessage(2, text) })
      const bubble = active?.host.querySelector('li div.break-words')
      expect(bubble?.className).toContain('text-[2rem]')
    }
  })

  it('keeps normal text size for mixed text, words, and bracket codes', () => {
    for (const text of ['good 👍', 'hello', '[感冒][不高兴]', '123', '  ']) {
      mountBubble({ message: textMessage(2, text) })
      const bubble = active?.host.querySelector('li div.break-words')
      expect(bubble?.className).not.toContain('text-[2rem]')
      expect(bubble?.className).toContain('text-body')
    }
  })

  it('renders known bracket emoji codes as face images', () => {
    mountBubble({ message: textMessage(2, '[感冒][不高兴][傲慢]') })

    const bubble = active?.host.querySelector('li div.break-words')
    const images = [...(bubble?.querySelectorAll('img') ?? [])]
    expect(images.map((image) => image.getAttribute('alt'))).toEqual([
      '[感冒]',
      '[不高兴]',
      '[傲慢]',
    ])
    expect(images.every((image) => image.getAttribute('src'))).toBe(true)
    expect(bubble?.textContent).toBe('')
  })

  it('keeps unknown bracket codes as raw text beside rendered emoji', () => {
    mountBubble({ message: textMessage(2, '你好[啤酒][未收录][气球]') })

    const bubble = active?.host.querySelector('li div.break-words')
    expect(bubble?.textContent).toBe('你好[未收录]')
    expect(
      [...(bubble?.querySelectorAll('img') ?? [])].map((image) => image.getAttribute('alt')),
    ).toEqual(['[啤酒]', '[气球]'])
  })

  it('shows the sender avatar and name only when requested', () => {
    mountBubble({
      message: textMessage(2, 'hello there'),
      senderName: 'Alice',
      showSender: true,
    })

    expect(active?.host.textContent).toContain('Alice')
    expect(active?.host.querySelector('li img, li [class*="rounded-full"]')).not.toBeNull()
  })

  it('reserves the sender line before the sender name resolves', () => {
    mountBubble({
      message: textMessage(2, 'hello there'),
      senderName: '',
      showSender: true,
    })

    const senderLine = active?.host.querySelector<HTMLElement>('li span.min-h-4')
    expect(senderLine).not.toBeNull()
    expect(senderLine?.className).toContain('mb-0.5')
    expect(senderLine?.className).toContain('block')
    expect(senderLine?.textContent).toBe('')
  })

  it('fills the reserved sender line with the sender name once it arrives', () => {
    mountBubble({
      message: textMessage(2, 'hello there'),
      senderName: 'Alice',
      showSender: true,
    })

    expect(active?.host.querySelector('li span.min-h-4')?.textContent).toBe('Alice')
  })

  it('preserves newlines in text bubbles', () => {
    mountBubble({ message: textMessage(2, 'first line\nsecond line') })

    const bubble = active?.host.querySelector('li div.break-words')
    expect(bubble?.className).toContain('whitespace-pre-wrap')
    expect(bubble?.textContent).toContain('first line\nsecond line')
  })

  it('never shows the sender on self messages even when requested', () => {
    mountBubble({
      message: textMessage(1, 'from me'),
      self: true,
      senderName: 'Me',
      showSender: true,
    })

    expect(active?.host.textContent).not.toContain('Me')
    expect(active?.host.querySelector('li')?.className).toContain('justify-end')
  })

  it('renders a withdrawn status without a bubble', () => {
    mountBubble({ message: textMessage(2, 'gone', 5), self: true })

    expect(active?.host.textContent).toContain(translateWeilaUi('message.withdrawnByMe'))
    expect(active?.host.textContent).not.toContain('gone')
  })

  it('renders an audio bubble with the real duration and emits play', async () => {
    const message = audioMessage(2)
    let played: WL_IDbMsgData | null = null
    mountBubble({ message, playing: false, onPlay: (m) => (played = m) })

    const button = active?.host.querySelector('button')
    button?.click()
    await flush()

    expect(played).toBe(message)
    expect(button?.getAttribute('aria-label')).toBe('Play voice message')
    expect(active?.host.textContent).toContain('1"')
  })

  it('derives the ptt duration from the ptt frame count', () => {
    mountBubble({ message: pttMessage(2) })

    expect(active?.host.textContent).toContain('2"')
  })

  it('fills the wave to the playback ratio while an audio message plays', () => {
    mountBubble({ message: audioMessage(2), playing: true, progressMs: 500 })

    expect(active?.host.textContent).toContain('1"')
    expect(active?.host.textContent).not.toContain('/')
    expect(active?.host.querySelectorAll('.opacity-100').length).toBe(8)
    expect(active?.host.querySelectorAll('.opacity-40').length).toBe(8)
    expect(active?.host.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Pause voice message',
    )
    expect(active?.host.querySelectorAll('.chat-audio-bar-playing').length).toBeGreaterThan(0)
  })

  it('freezes the wave fill while paused', () => {
    mountBubble({ message: audioMessage(2), playing: true, paused: true, progressMs: 1000 })

    expect(active?.host.textContent).toContain('1"')
    expect(active?.host.querySelectorAll('.opacity-100').length).toBe(16)
    expect(active?.host.querySelector('.chat-audio-bar-playing')).toBeNull()
  })

  it('labels unread received messages below the bubble', () => {
    mountBubble({ message: textMessage(2, 'unread'), showNewLabel: true })

    expect(active?.host.textContent).toContain('New')
  })

  it('omits the unread label for self messages', () => {
    mountBubble({ message: textMessage(1, 'mine'), self: true, showNewLabel: true })

    expect(active?.host.textContent).not.toContain('New')
  })

  it('renders image media with its thumbnail and forwards the raw preview url', () => {
    let previewed: ChatPreviewMedia | null = null
    mountBubble({ message: imageMessage(2), onPreviewMedia: (media) => (previewed = media) })

    const img = active?.host.querySelector('img')
    expect(img?.getAttribute('src')).toBe(
      'https://uploads.test/photo.jpg?x-oss-process=style/hw320',
    )

    img?.click()
    expect(previewed).toEqual({ kind: 'image', url: 'https://uploads.test/photo.jpg' })
  })

  it('renders a location bubble and forwards the clicked location', () => {
    let previewed: ChatLocation | null = null
    mountBubble({
      message: locationMessage(2),
      onPreviewLocation: (location) => (previewed = location),
    })
    const host = active?.host
    expect(host?.textContent).toContain('School gate')
    expect(host?.textContent).toContain('1 School Road')

    host?.querySelector('button')?.click()
    expect(previewed).toEqual({
      latitude: 30,
      longitude: 120,
      name: 'School gate',
      address: '1 School Road',
    })
  })

  it('renders a service bubble and forwards its location preview', () => {
    let previewed: ChatLocation | null = null
    mountBubble({
      message: serviceMessage(2),
      onPreviewLocation: (location) => (previewed = location),
    })

    expect(active?.host.textContent).toContain(translateWeilaUi('message.alarmSos'))

    active?.host.querySelector('button')?.click()
    expect(previewed).toEqual({
      latitude: 30,
      longitude: 120,
      name: 'West Lake',
      address: 'West Lake',
    })
  })

  it('keeps the unsupported placeholder for unknown message types', () => {
    mountBubble({ message: unknownMessage(2) })

    expect(active?.host.textContent).toContain(translateWeilaUi('message.unsupported'))
  })
})
