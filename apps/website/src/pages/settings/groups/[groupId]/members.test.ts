// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { h } from 'vue'
import GroupMembersPage from '~/pages/settings/groups/[groupId]/members.vue'
import TranslationSettingModal from '~/components/settings/TranslationSettingModal.vue'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { TranslationTarget } from '~/api/translation'

const apiMocks = vi.hoisted(() => ({
  getGroupMembers: vi.fn(),
  getTranslationLanguages: vi.fn(),
  changeGroupMember: vi.fn(),
}))

vi.mock('~/api/translation', () => ({
  ...apiMocks,
  TRANSLATION_SKILL: { off: 0, basicZhEn: 1, premiumZhEn: 2, google: 3, qwen: 4 },
  isMultiTranslationSkill: (skill: number) => skill === 3 || skill === 4,
}))

const showToast = vi.hoisted(() => vi.fn())

vi.mock('~/composables/useToast', () => ({
  useToast: () => ({ showToast }),
}))

vi.mock('~/composables/useAccountId', async (importOriginal) => {
  const { computed } = await import('vue')
  const actual = await importOriginal<typeof import('~/composables/useAccountId')>()
  return {
    ...actual,
    useAccountId: () => ({
      accountId: computed(() => 441),
      status: computed(() => 'ready' as const),
      error: computed(() => null),
      reload: async () => {},
    }),
  }
})

const MEMBER: TranslationTarget = {
  id: 5,
  number: 'V005',
  name: 'Member',
  avatar: '',
  state: 1,
  skill: 3,
  source: 'zh-CN',
  target: 'en-US',
}

let mounted: MountedPage | null = null

beforeEach(() => {
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  apiMocks.getGroupMembers.mockResolvedValue({ members: [MEMBER] })
  apiMocks.getTranslationLanguages.mockResolvedValue(['zh-CN', 'en-US'])
  apiMocks.changeGroupMember.mockResolvedValue(undefined)
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  showToast.mockReset()
})

async function mountMembers(url = '/settings/groups/9/members?name=Team'): Promise<MountedPage> {
  mounted = await mountPage(GroupMembersPage, {
    path: '/settings/groups/:groupId/members',
    url,
    locale: 'zh-CN',
  })
  await flush()
  await flush()
  return mounted
}

async function mountModal(item: TranslationTarget, error?: string): Promise<MountedPage> {
  mounted = await mountPage(
    {
      render: () =>
        h(TranslationSettingModal, {
          item,
          languages: ['zh-CN', 'en-US'],
          memberOnly: true,
          error,
        }),
    },
    { path: '/modal', url: '/modal' },
  )
  await flush()
  await flush()
  return mounted
}

function modalAlerts(): Element[] {
  return [...document.querySelectorAll('[data-slot="dialog-content"] [role="alert"]')]
}

function editButton(host: HTMLElement): HTMLButtonElement {
  const button = host.querySelector<HTMLButtonElement>('main li button')
  if (!button) throw new Error('member edit button is missing')
  return button
}

function dialogs(): NodeListOf<Element> {
  return document.querySelectorAll('[data-slot="dialog-content"]')
}

function confirmButton(): HTMLButtonElement {
  const buttons = [...dialogs()[0].querySelectorAll<HTMLButtonElement>('footer button')]
  const button = buttons[buttons.length - 1]
  if (!button) throw new Error('confirm button is missing')
  return button
}

describe('group members translation setting', () => {
  it('renders a submit failure inline in the open modal without an error dialog or toast', async () => {
    apiMocks.changeGroupMember.mockRejectedValueOnce(new Error('save failed'))
    const page = await mountMembers()

    editButton(page.host).click()
    await flush()
    await flush()
    expect(dialogs()).toHaveLength(1)

    confirmButton().click()
    await flush()
    await flush()

    expect(apiMocks.changeGroupMember).toHaveBeenCalledWith(441, 9, 5, 'zh-CN', 'en-US')
    const alert = [...dialogs()[0].querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('无法连接服务器，请检查网络后重试。'),
    )
    expect(alert?.textContent).toContain('无法连接服务器，请检查网络后重试。')
    expect(dialogs()[0].textContent).not.toContain('save failed')
    expect(dialogs()).toHaveLength(1)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('shows the server message for an API submit failure inline in the modal', async () => {
    apiMocks.changeGroupMember.mockRejectedValueOnce(new WeilaApiError(5, 'err', 'save failed'))
    const page = await mountMembers()

    editButton(page.host).click()
    await flush()
    await flush()
    confirmButton().click()
    await flush()
    await flush()

    const alert = [...dialogs()[0].querySelectorAll('[role="alert"]')].find((item) =>
      item.textContent?.includes('save failed'),
    )
    expect(alert?.textContent).toContain('save failed')
    expect(dialogs()).toHaveLength(1)
    expect(showToast).not.toHaveBeenCalled()
  })

  it('falls back to the member translation title when the name query is blank', async () => {
    const page = await mountMembers('/settings/groups/9/members?name=%20%20')

    expect(page.host.querySelector('header h1')?.textContent?.trim()).toBe('群成员翻译设置')
  })

  it('uses the member number when the member name is blank', async () => {
    apiMocks.getGroupMembers.mockResolvedValue({ members: [{ ...MEMBER, name: '   ' }] })
    const page = await mountMembers()

    const button = editButton(page.host)
    expect(button.getAttribute('aria-label')).toBe('设置V005的翻译')
    expect(button.getAttribute('title')).toBeTruthy()
  })
})

describe('translation setting modal messages', () => {
  it('shows one message when source and target are the same', async () => {
    await mountModal({ ...MEMBER, source: 'zh-CN', target: 'zh-CN' }, 'save failed')

    const alerts = modalAlerts()
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.textContent).toContain('Source and target languages must be different.')
    expect(alerts[0]?.textContent).not.toContain('save failed')
  })

  it('shows the submit error when the languages differ', async () => {
    await mountModal(MEMBER, 'save failed')

    const alerts = modalAlerts()
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.textContent).toContain('save failed')
  })
})

describe('translation setting modal motion contracts', () => {
  it('presses mode rows through the shared tinted press and the swap control through press', async () => {
    mounted = await mountPage(
      {
        render: () => h(TranslationSettingModal, { item: MEMBER, languages: ['zh-CN', 'en-US'] }),
      },
      { path: '/modal', url: '/modal' },
    )
    await flush()
    await flush()

    const modeButtons = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[data-slot="dialog-content"] button[aria-pressed]',
      ),
    ]
    expect(modeButtons).toHaveLength(4)
    for (const button of modeButtons) {
      expect(button.classList.contains('press-tint')).toBe(true)
      expect(button.classList.contains('transition-colors')).toBe(false)
      expect(button.classList.contains('active:scale-[0.97]')).toBe(false)
    }

    const swap = document.querySelector<HTMLButtonElement>(
      '[data-slot="dialog-content"] button[aria-label="Swap source and target languages"]',
    )
    expect(swap?.classList.contains('press')).toBe(true)
    expect(swap?.classList.contains('transition-transform')).toBe(false)
    expect(swap?.classList.contains('active:scale-[0.97]')).toBe(false)
  })
})
