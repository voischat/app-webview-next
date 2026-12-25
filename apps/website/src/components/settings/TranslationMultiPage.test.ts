// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { nextTick } from 'vue'
import MultiTranslationPage from '~/pages/settings/friends/multi-translation.vue'
import { WeilaApiError } from '~/api/client'
import { disposePage, flush, mountPage, type MountedPage } from '~/test/mount-page'
import type { TranslationTarget } from '~/api/translation'

const apiMocks = vi.hoisted(() => ({
  getTranslationMembership: vi.fn(),
  getTranslationTarget: vi.fn(),
  getTranslationLanguages: vi.fn(),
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

const LANGUAGES = ['zh-CN', 'en-US', 'ja-JP', 'de-DE']

const OFF_ITEM: TranslationTarget = {
  id: 5,
  number: 'V005',
  name: 'Member',
  avatar: '',
  state: 0,
  skill: 3,
  source: 'ja-JP',
  target: 'de-DE',
}

const ON_ITEM: TranslationTarget = {
  ...OFF_ITEM,
  state: 1,
  source: 'ja-JP',
  target: 'de-DE',
}

let mounted: MountedPage | null = null

beforeEach(() => {
  for (const mock of Object.values(apiMocks)) mock.mockReset()
  apiMocks.getTranslationMembership.mockResolvedValue({ skill: 3 })
  apiMocks.getTranslationTarget.mockResolvedValue(OFF_ITEM)
  apiMocks.getTranslationLanguages.mockResolvedValue(LANGUAGES)
  apiMocks.changeTranslationTarget.mockResolvedValue(OFF_ITEM)
})

afterEach(() => {
  if (mounted) disposePage(mounted)
  mounted = null
  document.documentElement.scrollTop = 0
})

function stubReducedMotion(matches: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  })
}

async function showBackToTop(): Promise<HTMLButtonElement> {
  document.documentElement.scrollTop = 700
  document.documentElement.dispatchEvent(new Event('scroll', { bubbles: true }))
  await nextTick()
  const button = document.querySelector<HTMLButtonElement>('button.fab')
  if (!button) throw new Error('back to top button is missing')
  return button
}

async function mountMulti(query: string): Promise<void> {
  mounted = await mountPage(MultiTranslationPage, {
    path: '/settings/friends/multi-translation',
    url: `/settings/friends/multi-translation?${query}`,
  })
  await flush()
  await flush()
}

function switchButton(): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>('[role="switch"]')
}

async function toggle(): Promise<void> {
  const button = switchButton()
  if (!button) throw new Error('translation switch is missing')
  button.click()
  await flush()
  await flush()
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('TranslationMultiPage', () => {
  it('reads the engine from membership and ignores a legacy friend-skill param', async () => {
    apiMocks.getTranslationTarget.mockResolvedValue(ON_ITEM)

    await mountMulti('friend-id=5&friend-skill=0')

    expect(apiMocks.getTranslationMembership).toHaveBeenCalledWith(441)
    expect(apiMocks.getTranslationLanguages).toHaveBeenCalledWith(3)
    expect(document.body.textContent).not.toContain('This translation mode is not supported yet.')
    expect(switchButton()?.getAttribute('aria-checked')).toBe('true')
  })

  it('shows the tip for a friend target when the account has no membership skill', async () => {
    apiMocks.getTranslationMembership.mockResolvedValue({ skill: null })

    await mountMulti('friend-id=5&friend-skill=4')

    expect(document.body.textContent).toContain('This translation mode is not supported yet.')
    expect(apiMocks.getTranslationLanguages).not.toHaveBeenCalled()
  })

  it('takes an AI target engine from the query and skips membership', async () => {
    await mountMulti('friend-id=5&friend-type=2&friend-skill=4')

    expect(apiMocks.getTranslationMembership).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationLanguages).toHaveBeenCalledWith(4)
    expect(switchButton()).toBeNull()
  })

  it('saves an AI target with the engine from the query', async () => {
    apiMocks.getTranslationTarget.mockResolvedValue(ON_ITEM)
    apiMocks.getTranslationMembership.mockResolvedValue({ skill: 3 })

    await mountMulti('friend-id=5&friend-type=2&friend-skill=4')

    document.querySelector<HTMLButtonElement>('footer button')?.click()
    await flush()
    await flush()

    expect(apiMocks.getTranslationMembership).not.toHaveBeenCalled()
    expect(apiMocks.changeTranslationTarget).toHaveBeenCalledWith('friends', 441, 5, {
      state: 1,
      skill: 4,
      source: 'ja-JP',
      target: 'de-DE',
    })
  })

  it('edits a legacy AI off row as Google', async () => {
    await mountMulti('friend-id=5&friend-type=2&friend-skill=0')

    expect(apiMocks.getTranslationMembership).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationLanguages).toHaveBeenCalledWith(3)
  })

  it('shows the tip for an AI target without a skill param', async () => {
    await mountMulti('friend-id=5&friend-type=2')

    expect(document.body.textContent).toContain('This translation mode is not supported yet.')
    expect(document.querySelector('footer')).toBeNull()
    expect(apiMocks.getTranslationMembership).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationTarget).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationLanguages).not.toHaveBeenCalled()
  })

  it('shows the tip for an AI target whose query skill is not a multi engine', async () => {
    await mountMulti('friend-id=5&friend-type=2&friend-skill=1')

    expect(document.body.textContent).toContain('This translation mode is not supported yet.')
    expect(apiMocks.getTranslationMembership).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationLanguages).not.toHaveBeenCalled()
  })

  it('uses the Google engine for languages and saves', async () => {
    await mountMulti('friend-id=5')

    await toggle()

    expect(apiMocks.getTranslationLanguages).toHaveBeenCalledWith(3)
    expect(apiMocks.changeTranslationTarget).toHaveBeenCalledWith('friends', 441, 5, {
      state: 1,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('uses the Qwen engine for languages and saves', async () => {
    apiMocks.getTranslationMembership.mockResolvedValue({ skill: 4 })

    await mountMulti('friend-id=5')

    await toggle()

    expect(apiMocks.getTranslationLanguages).toHaveBeenCalledWith(4)
    expect(apiMocks.changeTranslationTarget).toHaveBeenCalledWith('friends', 441, 5, {
      state: 1,
      skill: 4,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('shows the unsupported tip and skips target reads without a membership skill', async () => {
    apiMocks.getTranslationMembership.mockResolvedValue({ skill: null })

    await mountMulti('friend-id=5')

    expect(document.body.textContent).toContain('This translation mode is not supported yet.')
    expect(document.querySelector('footer')).toBeNull()
    expect(apiMocks.getTranslationTarget).not.toHaveBeenCalled()
    expect(apiMocks.getTranslationLanguages).not.toHaveBeenCalled()
  })

  it('shows the membership error and retries the membership read', async () => {
    apiMocks.getTranslationMembership
      .mockRejectedValueOnce(new Error('membership unavailable'))
      .mockResolvedValue({ skill: 3 })

    await mountMulti('friend-id=5')
    expect(document.body.textContent).toContain('membership unavailable')

    document.querySelector<HTMLButtonElement>('main button')?.click()
    await flush()
    await flush()

    expect(apiMocks.getTranslationMembership).toHaveBeenCalledTimes(2)
    expect(apiMocks.getTranslationTarget).toHaveBeenCalled()
  })

  it('re-reads the membership when the page becomes visible again', async () => {
    await mountMulti('friend-id=5')
    expect(apiMocks.getTranslationLanguages).toHaveBeenLastCalledWith(3)

    apiMocks.getTranslationMembership.mockResolvedValue({ skill: 4 })
    setVisibility('hidden')
    await flush()
    setVisibility('visible')
    await flush()
    await flush()

    expect(apiMocks.getTranslationMembership).toHaveBeenCalledTimes(2)
    expect(apiMocks.getTranslationLanguages).toHaveBeenLastCalledWith(4)
  })

  it('defaults an off row to Chinese-English instead of its stale pair', async () => {
    await mountMulti('friend-id=5')

    await toggle()

    expect(apiMocks.changeTranslationTarget).toHaveBeenCalledWith('friends', 441, 5, {
      state: 1,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('never restores the previous pair across an off then on cycle', async () => {
    apiMocks.getTranslationTarget.mockResolvedValue(ON_ITEM)

    await mountMulti('friend-id=5')

    await toggle()
    expect(apiMocks.changeTranslationTarget).toHaveBeenNthCalledWith(1, 'friends', 441, 5, {
      state: 0,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })

    await toggle()
    expect(apiMocks.changeTranslationTarget).toHaveBeenNthCalledWith(2, 'friends', 441, 5, {
      state: 1,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('resets a stored pair the membership language list no longer supports', async () => {
    apiMocks.getTranslationMembership.mockResolvedValue({ skill: 4 })
    apiMocks.getTranslationLanguages.mockResolvedValue(['zh-CN', 'en-US', 'ja-JP'])
    apiMocks.getTranslationTarget.mockResolvedValue(ON_ITEM)

    await mountMulti('friend-id=5')

    document.querySelector<HTMLButtonElement>('footer button')?.click()
    await flush()
    await flush()

    expect(apiMocks.changeTranslationTarget).toHaveBeenCalledWith('friends', 441, 5, {
      state: 1,
      skill: 4,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('falls back to the member number when the target name is blank', async () => {
    apiMocks.getTranslationTarget.mockResolvedValue({ ...ON_ITEM, name: '   ', number: 'V005' })

    await mountMulti('friend-id=5')

    expect(document.querySelector('main span.font-semibold')?.textContent?.trim()).toBe('V005')
    expect(document.querySelector('main')?.textContent).toContain('Weila number: V005')
  })

  it('shows a static loading skeleton while the target is pending', async () => {
    let resolveTarget: (value: TranslationTarget) => void = () => {}
    apiMocks.getTranslationTarget.mockImplementation(
      () =>
        new Promise<TranslationTarget>((resolve) => {
          resolveTarget = resolve
        }),
    )

    await mountMulti('friend-id=5')

    const status = document.querySelector<HTMLElement>('main [role="status"]')
    expect(status?.textContent).toContain('Loading…')
    expect(status?.querySelectorAll('.bg-surface-muted').length).toBeGreaterThan(0)
    expect(status?.querySelector('.animate-pulse')).toBeNull()

    resolveTarget(OFF_ITEM)
    await flush()
  })

  it('rolls the toggle back and reports the network fallback when saving fails', async () => {
    apiMocks.changeTranslationTarget.mockRejectedValueOnce(new Error('save failed'))

    await mountMulti('friend-id=5')

    await toggle()

    expect(switchButton()?.getAttribute('aria-checked')).toBe('false')
    expect(document.body.textContent).toContain(
      'Could not reach the server. Check your connection and try again.',
    )
    expect(document.body.textContent).not.toContain('save failed')
  })

  it('reports the server message when saving fails with an API error', async () => {
    apiMocks.changeTranslationTarget.mockRejectedValueOnce(
      new WeilaApiError(5, 'err', 'save failed'),
    )

    await mountMulti('friend-id=5')

    await toggle()

    expect(switchButton()?.getAttribute('aria-checked')).toBe('false')
    expect(document.body.textContent).toContain('save failed')
  })

  it('scrolls back to the top smoothly by default', async () => {
    stubReducedMotion(false)
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await mountMulti('friend-id=5')

    const button = await showBackToTop()
    button.click()

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
    scrollTo.mockRestore()
  })

  it('scrolls back to the top without animation when reduced motion is preferred', async () => {
    stubReducedMotion(true)
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await mountMulti('friend-id=5')

    const button = await showBackToTop()
    button.click()

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
    scrollTo.mockRestore()
  })

  describe('motion contracts', () => {
    it('gives every language button the shared tinted press instead of a color-only snap', async () => {
      await mountMulti('friend-id=5')

      const languageButtons = [
        ...document.querySelectorAll<HTMLButtonElement>('main button[aria-pressed]'),
      ]
      expect(languageButtons).toHaveLength(6)
      for (const button of languageButtons) {
        expect(button.classList.contains('press-tint')).toBe(true)
        expect(button.classList.contains('transition-colors')).toBe(false)
        expect(button.classList.contains('active:scale-[0.97]')).toBe(false)
      }

      const swap = document.querySelector<HTMLButtonElement>(
        'button[aria-label="Swap source and target languages"]',
      )
      expect(swap?.classList.contains('press')).toBe(true)
      expect(swap?.classList.contains('transition-transform')).toBe(false)
      expect(swap?.classList.contains('active:scale-[0.97]')).toBe(false)
    })
  })
})
