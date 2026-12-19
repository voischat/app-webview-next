// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { useCredentialSession } from '~/auth'
import type { Device } from '~/api/device'
import DetailPage from './[id].vue'

const featureFlag = vi.hoisted(() => {
  let openSession: boolean | 'unknown' = 'unknown'
  return {
    get openSession() {
      return openSession
    },
    set openSession(value: boolean | 'unknown') {
      openSession = value
    },
  }
})

const bridgeMocks = vi.hoisted(() => ({
  openSession: vi.fn(),
}))

vi.mock('~/bridge/feature-bridge', () => ({
  probeFeatureSupport: vi.fn(async () => {}),
  featureSupported: (key: string) => (key === 'open-session' ? featureFlag.openSession : 'unknown'),
}))

vi.mock('~/bridge/session-bridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/bridge/session-bridge')>()
  return { ...actual, openSession: bridgeMocks.openSession }
})

vi.mock('~/composables/useWebviewBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/composables/useWebviewBridge')>()
  return { ...actual, useWebviewBridge: () => null }
})

const apiMocks = vi.hoisted(() => ({
  getDeviceDetail: vi.fn(),
  getEmergencyContacts: vi.fn(),
  unbindDevice: vi.fn(),
  updateDeviceAvatar: vi.fn(),
  updateDeviceNick: vi.fn(),
  updateDeviceShareLocation: vi.fn(),
}))

vi.mock('~/api/device', () => apiMocks)

vi.mock('~/composables/useWechatRenewPayment', () => ({
  renewPayParams: () => ({ pkgName: '', wxpayAppId: '' }),
  useWechatRenewPayment: () => ({
    state: { value: { kind: 'idle' } },
    start: vi.fn(async () => {}),
    payOrder: vi.fn(async () => {}),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}))

const DEVICE: Device = {
  userId: 1848581,
  userNum: 'WL',
  nick: 'WL',
  avatar: '',
  product: '',
  imei: '',
  version: '',
  sdkVersion: '',
  activatedAt: '',
  online: true,
  battery: 0,
  shareLocation: false,
  locationSupport: true,
  reminderSupport: true,
  emergencySupport: true,
  simCard: null,
}

let mounted: MountedPage | null = null

function seedWebChatCredentials(): void {
  const { savedCredentials } = useAccountRegistry()
  const { session } = useCredentialSession()
  savedCredentials.value = [{ account: '10100464', password: 'pw', userId: 441 }]
  session.value = { token: 't', userId: 441, account: '10100464', source: 'credentials' }
}

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  featureFlag.openSession = 'unknown'
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  bridgeMocks.openSession.mockReset()
  const { savedCredentials } = useAccountRegistry()
  const { session } = useCredentialSession()
  savedCredentials.value = []
  session.value = null
})

function chatButton(): HTMLButtonElement | null {
  return mounted?.host.querySelector<HTMLButtonElement>('footer button.btn-primary') ?? null
}

function mainPaddingClasses(): string[] {
  const main = mounted?.host.querySelector<HTMLElement>('main')
  return main ? [...main.classList] : []
}

async function mountDetail(): Promise<void> {
  apiMocks.getDeviceDetail.mockResolvedValue(DEVICE)
  apiMocks.getEmergencyContacts.mockResolvedValue({
    quota: { friendMax: 10, phoneMax: 10 },
    contacts: [],
  })
  mounted = await mountPage(DetailPage, {
    path: '/devices/:id',
    url: '/devices/1848581',
    name: '/devices/[id]',
  })
  await flush()
  await flush()
}

describe('device detail chat CTA visibility', () => {
  it('hides the CTA when neither web chat nor the bridge answers', async () => {
    featureFlag.openSession = 'unknown'
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).not.toContain('pb-28')
  })

  it('shows the CTA when open-session is explicitly supported', async () => {
    featureFlag.openSession = true
    await mountDetail()

    expect(chatButton()).not.toBeNull()
    expect(mainPaddingClasses()).toContain('pb-28')
  })

  it('hides the CTA and its reserved space when open-session is unsupported', async () => {
    featureFlag.openSession = false
    await mountDetail()

    expect(chatButton()).toBeNull()
    expect(mainPaddingClasses()).not.toContain('pb-28')
  })

  it('shows the CTA from saved web chat credentials alone', async () => {
    featureFlag.openSession = 'unknown'
    seedWebChatCredentials()
    await mountDetail()

    expect(chatButton()).not.toBeNull()
    expect(mainPaddingClasses()).toContain('pb-28')
  })
})

describe('device detail chat CTA click', () => {
  it('routes into the in-app chat page when web chat is available', async () => {
    seedWebChatCredentials()
    await mountDetail()
    if (!mounted) throw new Error('page not mounted')

    chatButton()?.click()
    await flush()
    await flush()

    expect(mounted.router.currentRoute.value.path).toBe('/devices/1848581/chat')
    expect(bridgeMocks.openSession).not.toHaveBeenCalled()
  })

  it('falls back to the native open-session handoff without credentials', async () => {
    featureFlag.openSession = true
    bridgeMocks.openSession.mockResolvedValue({ ok: true })
    await mountDetail()

    chatButton()?.click()
    await flush()

    expect(bridgeMocks.openSession).toHaveBeenCalledWith({ id: 1848581, type: 1 })
    expect(mounted?.router.currentRoute.value.path).toBe('/devices/1848581')
  })
})
