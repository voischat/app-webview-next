// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { translateWeilaUi } from '@vois/weila-sdk-ui/i18n'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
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
        chat: { audioPlay: 'Play voice message', audioPause: 'Pause voice message' },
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

interface BubbleProps {
  message: WL_IDbMsgData
  paused?: boolean
  playing?: boolean
  progressMs?: number | null
  self?: boolean
  senderAvatar?: string | null
  senderName?: string
  onPlay?: (message: WL_IDbMsgData) => void
}

function mountBubble(props: BubbleProps): void {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () =>
      h(ChatMessageBubble, {
        ...props,
        onPlay: props.onPlay,
      }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
}

describe('ChatMessageBubble', () => {
  it('renders text messages', () => {
    mountBubble({ message: textMessage(2, 'hello there'), senderName: 'Alice' })

    expect(active?.host.textContent).toContain('hello there')
    expect(active?.host.textContent).toContain('Alice')
  })

  it('mirrors self messages to the right', () => {
    mountBubble({ message: textMessage(1, 'from me'), self: true })

    expect(active?.host.querySelector('li')?.className).toContain('flex-row-reverse')
  })

  it('renders a withdrawn status without a bubble', () => {
    mountBubble({ message: textMessage(2, 'gone', 5), self: true })

    expect(active?.host.textContent).toContain(translateWeilaUi('message.withdrawnByMe'))
    expect(active?.host.textContent).not.toContain('gone')
  })

  it('renders an audio bubble that emits play with the message', async () => {
    const message = audioMessage(2)
    let played: WL_IDbMsgData | null = null
    mountBubble({ message, playing: false, onPlay: (m) => (played = m) })

    const button = active?.host.querySelector('button')
    button?.click()
    await flush()

    expect(played).toBe(message)
    expect(button?.getAttribute('aria-label')).toBe('Play voice message')
  })

  it('shows the elapsed progress while an audio message plays', () => {
    mountBubble({ message: audioMessage(2), playing: true, progressMs: 2500 })

    expect(active?.host.textContent).toContain('2s')
    expect(active?.host.querySelector('button')?.getAttribute('aria-label')).toBe(
      'Pause voice message',
    )
  })

  it('labels media messages with the sdk preview labels', () => {
    mountBubble({ message: imageMessage(2) })
    expect(active?.host.textContent).toContain(translateWeilaUi('session.preview.image'))

    mountBubble({ message: locationMessage(2) })
    expect(active?.host.textContent).toContain('School gate')
  })
})
