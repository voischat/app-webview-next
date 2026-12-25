// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import FriendsProfilePage from '~/pages/settings/friends/[id].vue'
import GroupsProfilePage from '~/pages/settings/groups/[groupId]/index.vue'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { TranslationTarget } from '~/api/translation'

const apiMocks = vi.hoisted(() => ({
  getTranslationTarget: vi.fn(),
  changeTranslationTarget: vi.fn(),
}))

vi.mock('~/api/translation', () => ({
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

function headerTitle(): string {
  return document.querySelector('header h1')?.textContent?.trim() ?? ''
}

function alertText(): string {
  return document.querySelector('[role="alert"]')?.textContent?.trim() ?? ''
}

function modeButton(label: string): HTMLButtonElement {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('main button[aria-pressed]')]
  const button = buttons.find((item) => item.textContent?.trim() === label)
  if (!button) throw new Error(`mode button ${label} is missing`)
  return button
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

describe('TranslationProfilePage header title', () => {
  it('keeps the stable settings title without a name query after the item loads', async () => {
    await mountProfile(ITEM, 'friend-type=2')

    expect(headerTitle()).toBe('Translation settings')
    expect(headerTitle()).not.toBe('Member')
  })

  it('shows the name carried in the query and keeps it after the item loads', async () => {
    await mountProfile(ITEM, 'name=Alice&friend-type=2')

    expect(headerTitle()).toBe('Alice')
  })
})

describe('TranslationProfilePage blank fields', () => {
  it('falls back to the member number when the name is blank', async () => {
    await mountProfile({ ...ITEM, name: '   ', number: ' V005 ' }, 'friend-type=2')

    expect(document.querySelector('main span.font-semibold')?.textContent?.trim()).toBe('V005')
    expect(document.querySelector('main')?.textContent).toContain('Weila number: V005')
  })

  it('hides the number line when the number is blank', async () => {
    await mountProfile({ ...ITEM, name: 'Member', number: '   ' }, 'friend-type=2')

    expect(document.body.textContent).not.toContain('Weila number')
    expect(document.body.textContent).toContain('Member')
  })

  it('carries the fallback member number in the members link when the group name is blank', async () => {
    apiMocks.getTranslationTarget.mockResolvedValue({ ...ITEM, name: '   ', number: 'V005' })
    mounted = await mountPage(GroupsProfilePage, {
      path: '/settings/groups/:groupId',
      url: '/settings/groups/5?group-type=2',
    })
    await flush()
    await flush()

    const link = document.querySelector<HTMLAnchorElement>('a[href*="/members"]')
    const href = link?.getAttribute('href') ?? ''
    expect(href).toContain('/settings/groups/5/members')
    expect(href).toContain('name=V005')
  })
})

describe('TranslationProfilePage save errors', () => {
  it('shows the network fallback when a save fails with a plain error', async () => {
    apiMocks.changeTranslationTarget.mockRejectedValueOnce(new Error('save failed'))
    await mountProfile(ITEM, 'friend-type=2')

    modeButton('Off').click()
    await flush()
    await flush()

    expect(alertText()).toContain(
      'Could not reach the server. Check your connection and try again.',
    )
    expect(alertText()).not.toContain('save failed')
  })

  it('shows the server message when a save fails with an API error', async () => {
    apiMocks.changeTranslationTarget.mockRejectedValueOnce(
      new WeilaApiError(5, 'err', 'save failed'),
    )
    await mountProfile(ITEM, 'friend-type=2')

    modeButton('Off').click()
    await flush()
    await flush()

    expect(alertText()).toContain('save failed')
  })
})

describe('TranslationProfilePage motion contracts', () => {
  it('presses mode rows through the shared tinted press instead of a color-only snap', async () => {
    await mountProfile(ITEM, 'friend-type=2')

    const modeControls = [
      ...document.querySelectorAll<HTMLElement>(
        'main button[aria-pressed], main a[href*="multi-translation"]',
      ),
    ]
    expect(modeControls).toHaveLength(4)
    for (const control of modeControls) {
      expect(control.classList.contains('press-tint')).toBe(true)
      expect(control.classList.contains('transition-colors')).toBe(false)
      expect(control.classList.contains('active:scale-[0.97]')).toBe(false)
    }
  })

  it('presses the swap control through the shared press shortcut', async () => {
    await mountProfile({ ...ITEM, skill: 2 }, 'friend-type=2')

    const swap = document.querySelector<HTMLButtonElement>(
      'button[aria-label="Swap source and target languages"]',
    )
    expect(swap?.classList.contains('press')).toBe(true)
    expect(swap?.classList.contains('transition-transform')).toBe(false)
    expect(swap?.classList.contains('active:scale-[0.97]')).toBe(false)
  })
})
