// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import SessionPage from './session.vue'
import SESSION_SOURCE from './session.vue?raw'
import type { WL_IDbMsgData, WL_IDbUserInfo, WL_PttPlayInd } from '@vois/weila-sdk-core'

Element.prototype.scrollTo = () => {}

vi.mock('@vois/weila-sdk-core', async () => {
  const { createWeilaSdkCoreMock } = await import('~/test/weila-sdk-core-mock')
  return createWeilaSdkCoreMock()
})

const state = vi.hoisted(() => {
  const sendText: string[] = []
  const getMsgDatasCalls: Array<{ count: number; fromMsgId: number }> = []
  const logs = {
    sendText,
    requestTalk: 0,
    releaseTalk: 0,
    requestTalkResult: true,
    getMsgDatasCalls,
    getSessionsFromDbCalls: 0,
    setActiveSession: 0,
    playSingle: 0,
    pauseSingle: 0,
    resumeSingle: 0,
  }

  type FakeEventCallback = (eventId: number, payload: WL_PttPlayInd | undefined) => void

  const eventCallbacks = new Set<FakeEventCallback>()

  const loginUser = {
    userId: 1,
    weilaNum: '10000',
    sex: 1,
    nick: 'Me',
    pinyinName: 'me',
    avatar: '',
    status: 1,
    userType: 0,
    created: 0,
  }

  const session = {
    combo_id_type: '9001-1',
    sessionId: '9001',
    sessionType: 1,
    sessionName: 'Watch',
    sessionAvatar: '',
    readMsgId: 0,
    lastMsgId: 2,
    latestUpdate: Date.now(),
    status: 1,
  }
  function textMessage(
    comboId: string,
    msgId: number,
    text: string,
    senderId: number,
  ): WL_IDbMsgData {
    return {
      combo_id: comboId,
      senderId,
      sessionId: '9001',
      sessionType: 1,
      msgId,
      created: Date.now(),
      autoReply: 0,
      status: 1,
      msgType: 0,
      textData: text,
    }
  }

  const messages: WL_IDbMsgData[] = [
    textMessage('m1', 1, 'hello', 2),
    textMessage('m2', 2, 'hi back', 1),
  ]
  const olderMessages: WL_IDbMsgData[] = []

  const realtimePttMessage: WL_IDbMsgData = {
    combo_id: 'ptt1',
    senderId: 2,
    sessionId: '9001',
    sessionType: 1,
    msgId: 3,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 7,
    pttData: {
      seq: 0,
      seqInPackage: 0,
      sourceType: 0,
      frameCount: 10,
      mark: 0,
      data: new Uint8Array([1, 2]),
    },
  }

  const core = {
    weila_getSessionsFromDb: async () => {
      logs.getSessionsFromDbCalls += 1
      return [session]
    },
    weila_getSessions: () => [session],
    weila_updateSessionProfile: async () => session,
    weila_onEvent: (callback: FakeEventCallback) => {
      eventCallbacks.add(callback)
    },
    weila_offEvent: (callback: FakeEventCallback) => {
      eventCallbacks.delete(callback)
    },
    weila_getMsgDatas: async (
      _sessionId: string,
      _sessionType: number,
      fromMsgId: number,
      count: number,
    ) => {
      logs.getMsgDatasCalls.push({ count, fromMsgId })
      if (fromMsgId > 0) return olderMessages
      return messages.filter((message) => !pendingRealtime.has(message.combo_id))
    },
    weila_getUserInfo: async (userId: number): Promise<WL_IDbUserInfo> => ({
      ...loginUser,
      userId,
      nick: 'Alice',
    }),
    weila_getGroupMembers: async () => [],
    weila_playSingle: async () => {
      logs.playSingle += 1
      return true
    },
    weila_stopSingle: async () => {},
    weila_pauseSingle: () => {
      logs.pauseSingle += 1
    },
    weila_resumeSingle: () => {
      logs.resumeSingle += 1
    },
    weila_getSinglePlayProgress: async () => 1500,
    weila_sendTextMsg: async (_sessionId: string, _sessionType: number, text: string) => {
      logs.sendText.push(text)
      return true
    },
    weila_sendImage: async () => true,
    weila_sendFile: async () => true,
    weila_sendVideo: async () => true,
    weila_sendPosition: async () => true,
    weila_requestTalk: async () => {
      logs.requestTalk += 1
      return logs.requestTalkResult
    },
    weila_releaseTalk: async () => {
      logs.releaseTalk += 1
      return true
    },
    weila_setActiveSession: async () => {
      logs.setActiveSession += 1
      return true
    },
    weila_clearActiveSession: () => {},
  }

  const pendingRealtime = new Set<string>()

  function emitPttEvent(pttState: number): void {
    if (pttState === 1) pendingRealtime.add(realtimePttMessage.combo_id)
    for (const callback of eventCallbacks) {
      callback(2, { msgData: realtimePttMessage, indData: { source: 0, state: pttState } })
    }
  }

  function finishRealtime(): void {
    pendingRealtime.delete(realtimePttMessage.combo_id)
    messages.push(realtimePttMessage)
  }

  function resetLogs(): void {
    logs.sendText.length = 0
    logs.requestTalk = 0
    logs.releaseTalk = 0
    logs.requestTalkResult = true
    logs.getMsgDatasCalls.length = 0
    logs.getSessionsFromDbCalls = 0
    logs.setActiveSession = 0
    logs.playSingle = 0
    logs.pauseSingle = 0
    logs.resumeSingle = 0
    pendingRealtime.clear()
    olderMessages.length = 0
    messages.length = 2
    messages[0] = textMessage('m1', 1, 'hello', 2)
    messages[1] = textMessage('m2', 2, 'hi back', 1)
    session.sessionType = 1
    session.readMsgId = 0
  }

  function backdateFirstMessage(): void {
    messages[0] = { ...messages[0], created: Date.now() - 10 * 60_000 }
  }

  function backdateFirstMessageAsSeconds(): void {
    messages[0] = { ...messages[0], created: Math.floor((Date.now() - 10 * 60_000) / 1000) }
  }

  return {
    logs,
    loginUser,
    core,
    session,
    messages,
    olderMessages,
    textMessage,
    emitPttEvent,
    finishRealtime,
    resetLogs,
    backdateFirstMessage,
    backdateFirstMessageAsSeconds,
    realtimePttMessage,
  }
})

vi.mock('~/weila/core', async () => {
  const { ref } = await import('vue')
  return {
    getCore: () => state.core,
    loginState: ref({ kind: 'ready' }),
    audioReady: ref(true),
    loginUserInfo: ref(state.loginUser),
    startWeilaSession: async () => {},
  }
})

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'en',
    messages: {
      en: {
        chat: {
          title: 'Chat',
          unavailableTitle: 'Chat unavailable',
          unavailableNoCredentials: 'Chat is not available in this build.',
          pttFailed: 'Could not record the voice message.',
          sendBlocked: 'Sending is not available right now.',
          sendFailed: 'Message failed to send.',
          audioPlay: 'Play voice message',
          audioPause: 'Pause voice message',
          pttHold: 'Hold to talk',
          pttRelease: 'Release to send',
          send: 'Send',
          inputPlaceholder: 'Type a message',
          realtimePttPlaying: 'Playing live voice',
          realtimePttFinishing: 'Finishing live voice',
          sessionUnavailable: 'This channel is unavailable',
          newMessage: 'New',
          closePreview: 'Close preview',
          backToBottom: 'Back to bottom',
        },
        translation: { loading: 'Loading…', retry: 'Try again' },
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

beforeEach(() => {
  state.resetLogs()
})

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 30))
async function settle(): Promise<void> {
  await flush()
  await nextTick()
  await flush()
}

async function mountSession(query = '?sessionId=9001&sessionType=1'): Promise<HTMLElement> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/chat/session', name: 'chat-session', component: SessionPage }],
  })
  await router.push(`/chat/session${query}`)
  await router.isReady()

  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(SessionPage) })
  app.use(router)
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  await settle()
  return host
}

function composerInput(host: HTMLElement): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>('footer input[type="text"]')
  if (!input) throw new Error('composer input is missing')
  return input
}

function sendButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('footer button[aria-label="Send"]')
  if (!button) throw new Error('send button is missing')
  return button
}

function pttButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('footer button[aria-label="Hold to talk"]')
  if (!button) throw new Error('ptt button is missing')
  return button
}

function bubbles(host: HTMLElement): HTMLElement[] {
  return Array.from(host.querySelectorAll('ul > li'))
}

function imageMessage(comboId: string, msgId: number): WL_IDbMsgData {
  return {
    combo_id: comboId,
    senderId: 2,
    sessionId: '9001',
    sessionType: 1,
    msgId,
    created: Date.now(),
    autoReply: 0,
    status: 1,
    msgType: 2,
    fileInfo: { fileSize: 10, fileName: 'photo.jpg', fileUrl: 'http://uploads.test/photo.jpg' },
  }
}

function locationMessage(comboId: string, msgId: number): WL_IDbMsgData {
  return {
    combo_id: comboId,
    senderId: 2,
    sessionId: '9001',
    sessionType: 1,
    msgId,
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

function previewDialog(): HTMLElement | null {
  return document.body.querySelector<HTMLElement>('[role="dialog"]')
}

describe('chat session page', () => {
  it('renders history messages and syncs the active session', async () => {
    const host = await mountSession()

    expect(bubbles(host).length).toBe(2)
    expect(host.textContent).toContain('hello')
    expect(host.textContent).toContain('hi back')
    expect(bubbles(host).some((bubble) => bubble.classList.contains('chat-message-enter'))).toBe(
      false,
    )
    expect(state.logs.setActiveSession).toBeGreaterThanOrEqual(1)
  })

  it('stamps each message row with its combo id for the scroll anchor', async () => {
    const host = await mountSession()

    const ids = bubbles(host).map((li) => li.getAttribute('data-msg-id'))
    expect(ids).toEqual(['m1', 'm2'])
  })

  it('sends text through the gate and clears the composer', async () => {
    const host = await mountSession()
    const input = composerInput(host)

    input.value = 'where are you'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await settle()

    sendButton(host).click()
    await settle()

    expect(state.logs.sendText).toEqual(['where are you'])
    expect(composerInput(host).value).toBe('')
  })

  it('keeps the composer empty-submit safe', async () => {
    const host = await mountSession()

    sendButton(host).click()
    await settle()

    expect(state.logs.sendText).toEqual([])
  })

  it('runs the ptt hold state machine', async () => {
    const host = await mountSession()
    const button = pttButton(host)

    button.dispatchEvent(new Event('pointerdown'))
    await settle()

    expect(state.logs.requestTalk).toBe(1)
    expect(button.getAttribute('aria-label')).toBe('Release to send')

    button.dispatchEvent(new Event('pointerup'))
    await settle()

    expect(state.logs.releaseTalk).toBe(1)
    expect(button.getAttribute('aria-label')).toBe('Hold to talk')
  })

  it('routes a paused voice bubble tap back into resume', async () => {
    const audioMessage: WL_IDbMsgData = {
      ...state.textMessage('m3', 3, '', 2),
      msgType: 1,
      audioData: { frameCount: 150, data: new Uint8Array([1, 2]) },
    }
    state.messages.push(audioMessage)
    const host = await mountSession()
    const playButton = host.querySelector<HTMLButtonElement>('[data-msg-id="m3"] button')
    expect(playButton).toBeTruthy()
    playButton!.click()
    await settle()
    expect(state.logs.playSingle).toBe(1)
    playButton!.click()
    await settle()
    expect(state.logs.pauseSingle).toBe(1)
    playButton!.click()
    await settle()
    expect(state.logs.resumeSingle).toBe(1)
    expect(state.logs.pauseSingle).toBe(1)
  })

  it('surfaces a failed talk request through the error path', async () => {
    const host = await mountSession()
    const button = pttButton(host)

    state.logs.requestTalkResult = false
    button.dispatchEvent(new Event('pointerdown'))
    await settle()

    expect(state.logs.requestTalk).toBe(1)
    expect(state.logs.releaseTalk).toBe(0)
    expect(button.getAttribute('aria-label')).toBe('Hold to talk')
  })

  it('leaves the ptt button available when audio is ready', async () => {
    const host = await mountSession()

    expect(pttButton(host).disabled).toBe(false)
    expect(host.textContent).not.toContain('Voice is unavailable')
  })

  it('holds realtime ptt out of the list until it finishes, then reloads', async () => {
    const host = await mountSession()
    expect(bubbles(host).length).toBe(2)

    state.emitPttEvent(1)
    await settle()

    expect(host.textContent).toContain('Playing live voice')
    expect(bubbles(host).length).toBe(2)

    state.finishRealtime()
    state.emitPttEvent(2)
    await settle()
    await settle()

    expect(bubbles(host).length).toBe(3)
    expect(bubbles(host)[2]?.classList.contains('chat-message-enter')).toBe(true)
    expect(
      bubbles(host)
        .slice(0, 2)
        .some((bubble) => bubble.classList.contains('chat-message-enter')),
    ).toBe(false)
    expect(host.textContent).not.toContain('Playing live voice')
    const reloadCalls = state.logs.getMsgDatasCalls.filter((call) => call.fromMsgId === 0)
    expect(reloadCalls.length).toBeGreaterThanOrEqual(2)
    expect(state.logs.getSessionsFromDbCalls).toBeGreaterThanOrEqual(2)
  })

  it('shows the unavailable state for an unknown session', async () => {
    const host = await mountSession('?sessionId=404&sessionType=1')

    expect(host.textContent).toContain('This channel is unavailable')
    expect(host.querySelector('footer input[type="text"]')).toBeNull()
  })

  it('inserts a centered time separator after a five-minute gap', async () => {
    state.backdateFirstMessage()
    const host = await mountSession()

    const separators = host.querySelectorAll('ul > div')
    expect(separators.length).toBe(1)
    expect(separators[0]?.className).toContain('text-center')
    expect(separators[0]?.textContent).toMatch(/^\d{2}:\d{2}$/)
    expect(bubbles(host).length).toBe(2)
  })

  it('renders no separator when messages are close together', async () => {
    const host = await mountSession()

    expect(host.querySelectorAll('ul > div').length).toBe(0)
  })

  it('inserts separators for second-based sdk timestamps too', async () => {
    state.backdateFirstMessageAsSeconds()
    const host = await mountSession()

    expect(host.querySelectorAll('ul > div').length).toBe(1)
  })

  it('labels received messages above the read watermark as new', async () => {
    const host = await mountSession()

    const labels = Array.from(host.querySelectorAll('span')).filter(
      (span) => span.className.includes('text-chat-accent') && span.textContent === 'New',
    )
    expect(labels.length).toBe(1)
  })

  it('shows group sender avatars and names only on received messages', async () => {
    state.session.sessionType = 2
    const host = await mountSession('?sessionId=9001&sessionType=2')

    const list = bubbles(host)
    expect(list.length).toBe(2)
    expect(list[0]?.textContent).toContain('Alice')
    expect(list[0]?.querySelector('[class*="rounded-full"]')).not.toBeNull()
    expect(list[1]?.textContent).not.toContain('Alice')
    expect(list[1]?.querySelector('[class*="rounded-full"]')).toBeNull()
  })

  it('upgrades http avatar links to https on the header and group senders', async () => {
    state.session.sessionType = 2
    state.session.sessionAvatar =
      'http://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905'
    state.loginUser.avatar =
      'http://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/u/441/d784_avt.jpg?v=2'
    try {
      const host = await mountSession('?sessionId=9001&sessionType=2')

      const headerSrc = host.querySelector('header img')?.getAttribute('src')
      expect(headerSrc).toBe(
        'https://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905',
      )
      const senderSrc = bubbles(host)[0]?.querySelector('img')?.getAttribute('src')
      expect(senderSrc).toBe(
        'https://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/u/441/d784_avt.jpg?v=2',
      )
    } finally {
      state.session.sessionAvatar = ''
      state.loginUser.avatar = ''
    }
  })

  it('drops junk avatar links so the initials fallback renders', async () => {
    state.session.sessionAvatar = 'javascript:alert(1)'
    try {
      const host = await mountSession()

      expect(host.querySelector('header img')).toBeNull()
      expect(host.querySelector('header [class*="rounded-full"]')).not.toBeNull()
    } finally {
      state.session.sessionAvatar = ''
    }
  })

  it('opens the fullscreen image preview from a media bubble and closes it from the backdrop', async () => {
    state.messages.push(imageMessage('img1', 4))
    const host = await mountSession()

    const thumbnail = host.querySelector<HTMLImageElement>('ul > li img')
    expect(thumbnail?.getAttribute('src')).toBe(
      'https://uploads.test/photo.jpg?x-oss-process=style/hw320',
    )
    thumbnail?.click()
    await settle()

    const dialog = previewDialog()
    expect(dialog).not.toBeNull()
    expect(dialog?.querySelector('img')?.getAttribute('src')).toBe('https://uploads.test/photo.jpg')

    dialog?.click()
    await settle()
    expect(previewDialog()).toBeNull()
  })

  it('opens the location preview from a location bubble and closes it from the close button', async () => {
    state.messages.push(locationMessage('loc1', 4))
    const host = await mountSession()

    host.querySelector<HTMLButtonElement>('ul > li button')?.click()
    await settle()

    const dialog = previewDialog()
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('School gate')
    expect(dialog?.textContent).toContain('1 School Road')
    expect(dialog?.textContent).toContain('30, 120')

    const closeButton = dialog?.querySelector<HTMLButtonElement>('button')
    expect(closeButton?.getAttribute('aria-label')).toBe('Close preview')
    expect(closeButton?.classList.contains('press')).toBe(true)
    closeButton?.click()
    await settle()
    expect(previewDialog()).toBeNull()
  })

  it('keeps the preview mounted but closed until a media bubble opens it', async () => {
    await mountSession()

    expect(previewDialog()).toBeNull()
  })

  it('keeps scroll chaining inside the message list', async () => {
    const host = await mountSession()

    const list = host.querySelector<HTMLElement>('div.overflow-y-auto')
    expect(list).not.toBeNull()
    expect(list?.className).toContain('overscroll-contain')
  })

  it('animates only messages that arrive after the history render', async () => {
    state.messages[0] = { ...state.messages[0], msgId: 100 }
    state.messages[1] = { ...state.messages[1], msgId: 101 }
    for (let msgId = 102; msgId < 120; msgId += 1) {
      state.messages.push(state.textMessage(`h${msgId}`, msgId, `history ${msgId}`, 2))
    }
    state.olderMessages.push(state.textMessage('older', 99, 'older page', 2))

    const host = await mountSession()

    expect(bubbles(host).length).toBe(21)
    expect(bubbles(host)[0]?.textContent).toContain('older page')
    expect(bubbles(host).some((bubble) => bubble.classList.contains('chat-message-enter'))).toBe(
      false,
    )
  })

  it('pins the new-message entrance to transform and opacity with a reduced-motion fade', () => {
    expect(SESSION_SOURCE).toContain('animation: chat-message-enter 200ms var(--ease-out);')
    const keyframes = SESSION_SOURCE.slice(SESSION_SOURCE.indexOf('@keyframes chat-message-enter '))
    expect(keyframes).toContain('opacity: 0;')
    expect(keyframes).toContain('transform: translateY(4px);')
    expect(keyframes).toContain('opacity: 1;')
    expect(keyframes).toContain('transform: translateY(0);')
    const reducedMotion = SESSION_SOURCE.slice(
      SESSION_SOURCE.indexOf('@media (prefers-reduced-motion: reduce)'),
    )
    expect(reducedMotion).toContain('animation: chat-message-enter-fade 200ms var(--ease-out);')
    expect(reducedMotion).not.toContain('transform')
  })

  it('labels the scroll button as back to bottom since it scrolls toward the newest message', () => {
    expect(SESSION_SOURCE).toContain("t('chat.backToBottom')")
    expect(SESSION_SOURCE).not.toContain("t('nav.backToTop')")
  })

  it('leaves back-button clearance to the header instead of the title slot', async () => {
    const host = await mountSession()

    expect(host.querySelector('header')?.textContent).toContain('Watch')
    expect(host.querySelector('header [class*="pl-18"]')).toBeNull()
  })
})
