// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import GroupMembersPage from '~/pages/settings/groups/[groupId]/members.vue'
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

async function mountMembers(): Promise<MountedPage> {
  mounted = await mountPage(GroupMembersPage, {
    path: '/settings/groups/:groupId/members',
    url: '/settings/groups/9/members?name=Team',
    locale: 'zh-CN',
  })
  await flush()
  await flush()
  return mounted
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
      item.textContent?.includes('save failed'),
    )
    expect(alert?.textContent).toContain('save failed')
    expect(dialogs()).toHaveLength(1)
    expect(showToast).not.toHaveBeenCalled()
  })
})
