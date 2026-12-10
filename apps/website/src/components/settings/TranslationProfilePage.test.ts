// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import FriendsProfilePage from '~/pages/settings/friends/[id].vue'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { TranslationTarget } from '~/utils/translation-api'

const apiMocks = vi.hoisted(() => ({
  getTranslationTarget: vi.fn(),
  changeTranslationTarget: vi.fn(),
}))

vi.mock('~/utils/translation-api', () => ({
  ...apiMocks,
  TRANSLATION_SKILL: { off: 0, basicZhEn: 1, premiumZhEn: 2, google: 3, qwen: 4 },
  isMultiTranslationSkill: (skill: number) => skill === 3 || skill === 4,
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

const ITEM: TranslationTarget = {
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
  apiMocks.getTranslationTarget.mockResolvedValue(ITEM)
  apiMocks.changeTranslationTarget.mockResolvedValue(ITEM)
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
})

async function mountProfile(item: TranslationTarget, query: string): Promise<void> {
  apiMocks.getTranslationTarget.mockResolvedValue(item)
  mounted = await mountPage(FriendsProfilePage, {
    path: '/settings/friends/:id',
    url: `/settings/friends/5?${query}`,
  })
  await flush()
  await flush()
}

function multiLink(): HTMLAnchorElement {
  const link = document.querySelector<HTMLAnchorElement>('a[href*="multi-translation"]')
  if (!link) throw new Error('multi-translation link is missing')
  return link
}

describe('TranslationProfilePage multi-translation link', () => {
  it('carries the skill to an AI target so the editor can read its engine', async () => {
    await mountProfile(ITEM, 'friend-type=2&friend-skill=4')

    const href = multiLink().getAttribute('href') ?? ''
    expect(href).toContain('/settings/friends/multi-translation')
    expect(href).toContain('friend-id=5')
    expect(href).toContain('friend-type=2')
    expect(href).toContain('friend-skill=4')
  })

  it('strips a legacy friend-skill query from a friend target', async () => {
    await mountProfile(ITEM, 'friend-skill=3')

    const href = multiLink().getAttribute('href') ?? ''
    expect(href).toContain('/settings/friends/multi-translation')
    expect(href).toContain('friend-id=5')
    expect(href).not.toContain('friend-skill')
    expect(href).not.toContain('friend-type')
  })

  it('highlights the multi-language row for the Google engine', async () => {
    await mountProfile({ ...ITEM, skill: 3 }, 'friend-type=2')

    expect(multiLink().className).toContain('bg-surface-selected')
  })

  it('highlights the multi-language row for the Qwen engine', async () => {
    await mountProfile({ ...ITEM, skill: 4 }, 'friend-type=2')

    expect(multiLink().className).toContain('bg-surface-selected')
  })
})
