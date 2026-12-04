import { describe, expect, it } from 'vite-plus/test'
import type { TranslationSetting } from './translation-api'
import {
  initialLanguagePair,
  isModeSelected,
  nextSettingForSkill,
  nextSkillForMode,
  normalizeLanguagePair,
  pickLanguagePair,
  rememberEnginePair,
  restoreEnginePair,
  swapLanguagePair,
  TRANSLATION_MODES,
  translationCacheKey,
  ZH_EN_LANGUAGES,
  type EnginePairCache,
} from './translation-setting'

const en = ['en-US', 'en-GB', 'ja-JP']

describe('nextSettingForSkill', () => {
  it('returns null when picking the active skill', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'zh-CN', target: 'en-US' }, 3, en),
    ).toBeNull()
  })

  it('returns null when translation is already off', () => {
    expect(nextSettingForSkill({ state: 0, skill: 3, source: '', target: '' }, 0, en)).toBeNull()
  })

  it('keeps the multilingual skill and the pair while turning off', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' }, 0, en),
    ).toEqual({ state: 0, skill: 3, source: 'zh-CN', target: 'en-US' })
  })

  it('turns a stored off row on with the picked skill', () => {
    expect(nextSettingForSkill({ state: 0, skill: 3, source: '', target: '' }, 2, en)).toEqual({
      state: 1,
      skill: 2,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('forces zh-CN <-> en-US for the basic skill', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'ja-JP', target: 'en-GB' }, 1, en),
    ).toEqual({
      state: 1,
      skill: 1,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('uses en as source for the zh-en skill when the previous source was english', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'en-US', target: 'ja-JP' }, 2, en),
    ).toEqual({
      state: 1,
      skill: 2,
      source: 'en-US',
      target: 'zh-CN',
    })
  })

  it('falls back to the first option when the previous source is unsupported', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' }, 3, [
        'fr-FR',
        'de-DE',
      ]),
    ).toEqual({ state: 1, skill: 3, source: 'fr-FR', target: 'de-DE' })
  })

  it('returns null when no second language is available for the multi skill', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' }, 3, ['fr-FR']),
    ).toBeNull()
  })
})

describe('nextSettingForSkill multilingual engines', () => {
  const languages = ['zh-CN', 'en-US', 'ja-JP']

  it('switches a standard row to the contextual engine and normalizes the pair', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'zh-CN', target: 'en-US' }, 4, languages),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
  })

  it('returns null while already on the contextual engine', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' }, 4, languages),
    ).toBeNull()
  })

  it('keeps the contextual engine and the pair while turning off', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' }, 0, languages),
    ).toEqual({ state: 0, skill: 4, source: 'ja-JP', target: 'de-DE' })
  })

  it('normalizes the pair against the new engine list', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'fr-FR', target: 'de-DE' }, 4, [
        'ja-JP',
        'en-GB',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'ja-JP', target: 'en-GB' })
  })

  it('keeps every transition inside the editor invariants', () => {
    const languages = ['en-US', 'ja-JP', 'de-DE']
    const settings: TranslationSetting[] = [
      { state: 0, skill: 3, source: '', target: '' },
      { state: 0, skill: 4, source: 'ja-JP', target: 'de-DE' },
      { state: 1, skill: 1, source: 'zh-CN', target: 'en-US' },
      { state: 1, skill: 2, source: 'en-US', target: 'zh-CN' },
      { state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' },
      { state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' },
    ]
    const nextSkills = [0, 1, 2, 3, 4] as const

    for (const current of settings) {
      for (const nextSkill of nextSkills) {
        const next = nextSettingForSkill(current, nextSkill, languages)
        const active = current.state === 1 && current.skill === nextSkill
        if (next == null) {
          expect(nextSkill === 0 ? current.state === 0 : active).toBe(true)
          continue
        }

        expect(next.state).toBe(nextSkill === 0 ? 0 : 1)
        if (nextSkill === 0) {
          expect(next.skill).toBe(current.skill === 3 || current.skill === 4 ? current.skill : 3)
          expect(next.source).toBe(current.source)
          expect(next.target).toBe(current.target)
        } else if (nextSkill === 1) {
          expect(next).toMatchObject({ skill: 1, source: 'zh-CN', target: 'en-US' })
        } else if (nextSkill === 2) {
          expect(next.skill).toBe(2)
          expect([next.source, next.target].sort()).toEqual(['en-US', 'zh-CN'])
        } else {
          expect(next.skill).toBe(nextSkill)
          expect(languages).toContain(next.source)
          expect(languages).toContain(next.target)
          expect(next.source).not.toBe(next.target)
        }
      }
    }
  })
})

describe('isModeSelected', () => {
  const [off, basic, premiumZhEn, multi] = TRANSLATION_MODES

  it('selects the multi row for both multilingual skills', () => {
    expect(isModeSelected({ state: 1, skill: 3, source: '', target: '' }, multi)).toBe(true)
    expect(isModeSelected({ state: 1, skill: 4, source: '', target: '' }, multi)).toBe(true)
    expect(isModeSelected({ state: 1, skill: 2, source: '', target: '' }, multi)).toBe(false)
  })

  it('selects a single-skill row only for its own skill', () => {
    expect(isModeSelected({ state: 1, skill: 1, source: '', target: '' }, basic)).toBe(true)
    expect(isModeSelected({ state: 1, skill: 2, source: '', target: '' }, premiumZhEn)).toBe(true)
    expect(isModeSelected({ state: 1, skill: 1, source: '', target: '' }, multi)).toBe(false)
  })

  it('selects off only while translation is off', () => {
    expect(isModeSelected({ state: 0, skill: 4, source: '', target: '' }, off)).toBe(true)
    expect(isModeSelected({ state: 1, skill: 3, source: '', target: '' }, off)).toBe(false)
    expect(isModeSelected(null, off)).toBe(false)
  })
})

describe('nextSkillForMode', () => {
  const [off, basic, premiumZhEn, multi] = TRANSLATION_MODES
  const contextual: TranslationSetting = { state: 1, skill: 4, source: '', target: '' }
  const standard: TranslationSetting = { state: 1, skill: 3, source: '', target: '' }
  const zhEn: TranslationSetting = { state: 1, skill: 2, source: '', target: '' }

  it('keeps the current multilingual engine when picking multi', () => {
    expect(nextSkillForMode(multi, contextual)).toBe(4)
    expect(nextSkillForMode(multi, standard)).toBe(3)
    expect(nextSkillForMode(multi, zhEn)).toBe(3)
  })

  it('maps the single-skill rows to their skills', () => {
    expect(nextSkillForMode(off, contextual)).toBe(0)
    expect(nextSkillForMode(basic, contextual)).toBe(1)
    expect(nextSkillForMode(premiumZhEn, contextual)).toBe(2)
  })
})

describe('normalizeLanguagePair', () => {
  const universe = ['zh-CN', 'en-US', 'ja-JP']
  const subsets = Array.from({ length: 1 << universe.length }, (_, mask) =>
    universe.filter((_, index) => mask & (1 << index)),
  )
  const settings: TranslationSetting[] = [
    { state: 1, skill: 3, source: 'zh-CN', target: 'en-US' },
    { state: 1, skill: 3, source: 'fr-FR', target: 'de-DE' },
    { state: 1, skill: 4, source: 'zh-CN', target: 'zh-CN' },
    { state: 0, skill: 4, source: 'zh-CN', target: '' },
  ]

  it('keeps a supported, distinct pair without copying it', () => {
    const setting = settings[0]
    expect(normalizeLanguagePair(setting, ['en-US', 'zh-CN'])).toBe(setting)
  })

  it('returns a valid pair for every subset that can form one', () => {
    for (const setting of settings) {
      for (const subset of subsets) {
        const distinct = [...new Set(subset)]
        const normalized = normalizeLanguagePair(setting, subset)

        if (distinct.length < 2) {
          expect(normalized).toBe(setting)
          continue
        }
        expect(distinct).toContain(normalized.source)
        expect(distinct).toContain(normalized.target)
        expect(normalized.source).not.toBe(normalized.target)
        expect(normalized.state).toBe(setting.state)
        expect(normalized.skill).toBe(setting.skill)
      }
    }
  })
})

describe('engine pair cache', () => {
  const fallback = { source: 'fr-FR', target: 'de-DE' }

  it('remembers each engine independently', () => {
    let cache: EnginePairCache = {}
    cache = rememberEnginePair(cache, 3, { source: 'af-ZA', target: 'am-ET' })
    cache = rememberEnginePair(cache, 4, { source: 'en-US', target: 'ja-JP' })

    expect(restoreEnginePair(cache, 3, fallback, [])).toEqual({ source: 'af-ZA', target: 'am-ET' })
    expect(restoreEnginePair(cache, 4, fallback, [])).toEqual({ source: 'en-US', target: 'ja-JP' })
  })

  it('falls back to the current pair when the engine has no cache', () => {
    expect(restoreEnginePair({}, 4, fallback, [])).toEqual(fallback)
  })

  it('normalizes a cached pair the new engine does not offer', () => {
    const cache = rememberEnginePair({}, 3, { source: 'af-ZA', target: 'am-ET' })

    expect(restoreEnginePair(cache, 3, fallback, ['ja-JP', 'en-GB'])).toEqual({
      source: 'ja-JP',
      target: 'en-GB',
    })
  })

  it('keeps a cached pair the new engine still offers', () => {
    const cache = rememberEnginePair({}, 3, { source: 'af-ZA', target: 'am-ET' })

    expect(restoreEnginePair(cache, 3, fallback, ['af-ZA', 'am-ET', 'en-US'])).toEqual({
      source: 'af-ZA',
      target: 'am-ET',
    })
  })

  it('returns a valid pair or the cached pair for every list subset', () => {
    const universe = ['zh-CN', 'en-US', 'ja-JP']
    const subsets = Array.from({ length: 1 << universe.length }, (_, mask) =>
      universe.filter((_, index) => mask & (1 << index)),
    )
    const cached = { source: 'af-ZA', target: 'am-ET' }
    const cache = rememberEnginePair({}, 3, cached)

    for (const subset of subsets) {
      const distinct = [...new Set(subset)]
      const restored = restoreEnginePair(cache, 3, fallback, subset)

      if (distinct.length < 2) {
        expect(restored).toEqual(cached)
        continue
      }
      expect(distinct).toContain(restored.source)
      expect(distinct).toContain(restored.target)
      expect(restored.source).not.toBe(restored.target)
    }
  })
})

describe('translationCacheKey', () => {
  it('keeps every friend independent', () => {
    expect(translationCacheKey('friends', 194343)).toBe('friends:194343')
    expect(translationCacheKey('friends', 194343)).not.toBe(translationCacheKey('friends', 194344))
  })

  it('separates friends from groups that share an id', () => {
    expect(translationCacheKey('friends', 7364)).not.toBe(translationCacheKey('groups', 7364))
  })
})

describe('pickLanguagePair', () => {
  it('keeps the current target when picking a different source', () => {
    expect(
      pickLanguagePair({ state: 1, skill: 3, source: 'en-US', target: 'ja-JP' }, 'source', 'de-DE'),
    ).toEqual({ state: 1, skill: 3, source: 'de-DE', target: 'ja-JP' })
  })

  it('swaps the pair when the new source equals the current target', () => {
    expect(
      pickLanguagePair({ state: 1, skill: 3, source: 'en-US', target: 'ja-JP' }, 'source', 'ja-JP'),
    ).toEqual({ state: 1, skill: 3, source: 'ja-JP', target: 'en-US' })
  })

  it('swaps the pair when the new target equals the current source', () => {
    expect(
      pickLanguagePair({ state: 1, skill: 3, source: 'en-US', target: 'ja-JP' }, 'target', 'en-US'),
    ).toEqual({ state: 1, skill: 3, source: 'ja-JP', target: 'en-US' })
  })
})

describe('swapLanguagePair', () => {
  it('flips source and target without touching state or skill', () => {
    expect(swapLanguagePair({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' })).toEqual({
      state: 1,
      skill: 2,
      source: 'en-US',
      target: 'zh-CN',
    })
  })
})

describe('ZH_EN_LANGUAGES', () => {
  it('exposes the two fixed zh-en languages', () => {
    expect(ZH_EN_LANGUAGES).toEqual(['zh-CN', 'en-US'])
  })
})

describe('initialLanguagePair', () => {
  it('keeps the stored pair when both languages are set', () => {
    expect(initialLanguagePair({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' })).toEqual({
      state: 1,
      skill: 3,
      source: 'ja-JP',
      target: 'de-DE',
    })
  })

  it('keeps the off state so a reopened page does not claim translation is on', () => {
    expect(initialLanguagePair({ state: 0, skill: 3, source: '', target: '' })).toEqual({
      state: 0,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('restores the stored pair on an off row instead of falling back to zh-en', () => {
    expect(initialLanguagePair({ state: 0, skill: 3, source: 'ar-JO', target: 'am-ET' })).toEqual({
      state: 0,
      skill: 3,
      source: 'ar-JO',
      target: 'am-ET',
    })
  })

  it('breaks a duplicate pair apart instead of leaving it equal', () => {
    expect(initialLanguagePair({ state: 1, skill: 3, source: 'ja-JP', target: 'ja-JP' })).toEqual({
      state: 1,
      skill: 3,
      source: 'ja-JP',
      target: 'zh-CN',
    })
    expect(initialLanguagePair({ state: 1, skill: 3, source: 'zh-CN', target: 'zh-CN' })).toEqual({
      state: 1,
      skill: 3,
      source: 'zh-CN',
      target: 'en-US',
    })
  })
})
