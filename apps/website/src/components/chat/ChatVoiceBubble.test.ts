// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import ChatVoiceBubble from './ChatVoiceBubble.vue'
import VOICE_SOURCE from './ChatVoiceBubble.vue?raw'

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

interface VoiceProps {
  message: WL_IDbMsgData
  paused?: boolean
  playing?: boolean
  progressMs?: number | null
  self?: boolean
  onPlay?: (message: WL_IDbMsgData) => void
}

function mountVoice(props: VoiceProps): HTMLElement {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({
    render: () => h(ChatVoiceBubble, { ...props }),
  })
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  return host
}

function audioMessage(): WL_IDbMsgData {
  return {
    combo_id: 'a1',
    senderId: 2,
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

const BAR_COUNT = 16
const full = (n: number) => Array.from({ length: n }, () => 'full')
const dimmed = (n: number) => Array.from({ length: n }, () => 'dimmed')

function barStates(host: HTMLElement): string[] {
  return Array.from(host.querySelectorAll('.chat-audio-bar')).map((bar) =>
    bar.classList.contains('opacity-100') ? 'full' : 'dimmed',
  )
}

function barGeometry(host: HTMLElement): string[] {
  return Array.from(host.querySelectorAll('.chat-audio-bar')).map(
    (bar) => `${bar.getAttribute('style') ?? ''}|${bar.classList.contains('w-[3px]')}`,
  )
}

describe('ChatVoiceBubble', () => {
  it('shows the duration label and full bars when idle', () => {
    const host = mountVoice({ message: audioMessage() })

    expect(host.textContent).toContain('1"')
    expect(host.textContent).not.toMatch(/\d:\d\d/)
    expect(barStates(host)).toEqual(full(BAR_COUNT))
  })

  it('fills the wave to the playback ratio while playing', () => {
    const message = audioMessage()
    const host = mountVoice({ message, playing: true, progressMs: 500 })

    expect(barStates(host)).toEqual([...full(8), ...dimmed(8)])
    expect(host.querySelector('.chat-audio-bar-playing')).not.toBeNull()

    const end = mountVoice({ message, playing: true, progressMs: 1000 })
    expect(barStates(end)).toEqual(full(BAR_COUNT))
  })

  it('freezes the fill and stops the scale wave while paused', () => {
    const host = mountVoice({
      message: audioMessage(),
      playing: true,
      paused: true,
      progressMs: 250,
    })

    expect(barStates(host)).toEqual([...full(4), ...dimmed(12)])
    expect(host.querySelector('.chat-audio-bar-playing')).toBeNull()
  })

  it('keeps bar geometry fixed while the fill advances', () => {
    const message = audioMessage()
    const idle = mountVoice({ message })
    const idleGeometry = barGeometry(idle)

    const playing = mountVoice({ message, playing: true, progressMs: 500 })
    expect(barGeometry(playing)).toEqual(idleGeometry)
  })

  it('emits play with the message on click', async () => {
    const message = audioMessage()
    let played: WL_IDbMsgData | null = null
    const host = mountVoice({ message, onPlay: (m) => (played = m) })

    host.querySelector('button')?.click()
    await flush()

    expect(played).toBe(message)
    expect(host.querySelector('button')?.getAttribute('aria-label')).toBe('Play voice message')
  })

  it('marks the wave as running only while audio plays and is not paused', () => {
    const message = audioMessage()
    const idle = mountVoice({ message })
    expect(idle.querySelector('.chat-audio-bar-playing')).toBeNull()

    const paused = mountVoice({ message, playing: true, paused: true })
    expect(paused.querySelector('.chat-audio-bar-playing')).toBeNull()

    const playing = mountVoice({ message, playing: true })
    expect(playing.querySelectorAll('.chat-audio-bar-playing').length).toBe(BAR_COUNT)
  })

  it('applies press feedback to the play button', () => {
    const host = mountVoice({ message: audioMessage() })

    const button = host.querySelector('button')
    expect(button?.classList.contains('press')).toBe(true)
    expect(button?.className).not.toContain('active:scale-[0.97]')
  })

  it('disables the audio wave animation under reduced motion', () => {
    const reducedMotion = VOICE_SOURCE.slice(
      VOICE_SOURCE.indexOf('@media (prefers-reduced-motion: reduce)'),
    )
    expect(reducedMotion).toContain('.chat-audio-bar')
    expect(reducedMotion).toContain('animation: none;')
    const keyframes = VOICE_SOURCE.slice(VOICE_SOURCE.indexOf('@keyframes chat-audio-wave'))
    expect(keyframes).toContain('transform: scaleY(1)')
    expect(keyframes).toContain('transform: scaleY(0.4)')
  })
})
