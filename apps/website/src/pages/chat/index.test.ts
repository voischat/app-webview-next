// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createApp, h } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter } from 'vue-router'
import ChatIndexPage from './index.vue'
import type { WL_IDbSession } from '@vois/weila-sdk-core'

vi.mock('@vois/weila-sdk-core', async () => {
  const { createWeilaSdkCoreMock } = await import('~/test/weila-sdk-core-mock')
  return createWeilaSdkCoreMock()
})

const state = vi.hoisted(() => {
  const eventCallbacks = new Set<(eventId: number) => void>()

  const session: WL_IDbSession = {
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

  const core = {
    weila_getSessionsFromDb: async () => [session],
    weila_getSessions: () => [session],
    weila_updateSessionProfile: async () => session,
    weila_getUserInfo: async (userId: number) => ({
      userId,
      weilaNum: '10000',
      sex: 1,
      nick: 'Alice',
      pinyinName: 'alice',
      avatar: '',
      status: 1,
      userType: 0,
      created: 0,
    }),
    weila_deleteSession: vi.fn(async () => true),
    weila_onEvent: (callback: (eventId: number) => void) => {
      eventCallbacks.add(callback)
    },
    weila_offEvent: (callback: (eventId: number) => void) => {
      eventCallbacks.delete(callback)
    },
  }

  return { core, session }
})

vi.mock('~/weila/core', async () => {
  const { ref } = await import('vue')
  return {
    getCore: () => state.core,
    loginState: ref({ kind: 'ready' }),
    audioReady: ref(true),
    loginUserInfo: ref(null),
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
          messagesTitle: 'Messages',
          unavailableTitle: 'Chat unavailable',
          unavailableNoCredentials: 'Chat is not available in this build.',
          sessionEnded: 'Session ended',
          invalidBadge: 'Unavailable',
          deleteSessionTitle: 'Delete session',
          deleteSession: 'Delete conversation',
          deleteFailed: 'Delete failed',
          yesterday: 'Yesterday',
        },
        modal: { cancel: 'Cancel' },
        translation: { loading: 'Loading…', retry: 'Try again' },
        nav: { back: 'Back', backToTop: 'Back to top', editPreviewUrl: 'Edit URL' },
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
async function settle(): Promise<void> {
  await flush()
  await new Promise((resolve) => setTimeout(resolve, 0))
  await flush()
}

async function mountIndex(): Promise<HTMLElement> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/chat', name: 'chat', component: ChatIndexPage }],
  })
  await router.push('/chat')
  await router.isReady()

  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(ChatIndexPage) })
  app.use(router)
  app.use(createTestI18n())
  app.mount(host)
  active = { app, host }
  await settle()
  return host
}

describe('chat index page', () => {
  it('lists sessions with upgraded https avatar links', async () => {
    state.session.sessionAvatar =
      'http://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905'

    const host = await mountIndex()

    const row = host.querySelector('ul li button')
    expect(row?.textContent).toContain('Watch')
    expect(row?.querySelector('img')?.getAttribute('src')).toBe(
      'https://weilaavatar.oss-cn-shenzhen.aliyuncs.com/usr/g/33810/bc12_avt.jpg?v=1785139905',
    )
  })

  it('drops junk avatar links so the initials fallback renders', async () => {
    state.session.sessionAvatar = 'data:image/png;base64,AAAA'

    const host = await mountIndex()

    expect(host.querySelector('ul li button img')).toBeNull()
    expect(host.querySelector('ul li button [class*="rounded-full"]')).not.toBeNull()
  })

  it('reveals the session list from the top when sessions arrive', async () => {
    state.session.sessionAvatar = ''

    const host = await mountIndex()

    const list = host.querySelector('ul')
    expect(list?.classList.contains('list-reveal')).toBe(true)
    const items = Array.from(host.querySelectorAll<HTMLElement>('ul > li'))
    expect(items).toHaveLength(1)
    expect(items[0]?.style.getPropertyValue('--reveal-delay')).toBe('0ms')
  })

  it('opens the delete confirm dialog from the swipe action and deletes on confirm', async () => {
    state.session.sessionAvatar = ''

    const host = await mountIndex()

    const swipeButtons = host.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="Delete conversation"]',
    )
    expect(swipeButtons).toHaveLength(1)

    swipeButtons[0]?.click()
    await settle()

    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.textContent).toContain('Delete session')
    expect(dialog?.textContent).toContain('Watch')

    const confirmButton = [
      ...(dialog?.querySelectorAll<HTMLButtonElement>('footer button') ?? []),
    ].find((item) => item.textContent?.trim() !== 'Cancel')
    confirmButton?.click()
    await settle()
    await settle()

    expect(state.core.weila_deleteSession).toHaveBeenCalledWith('9001', 1)
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
  })
})
