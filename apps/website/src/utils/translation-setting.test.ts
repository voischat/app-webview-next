import { describe, expect, it } from 'vite-plus/test'
import {
  initialLanguagePair,
  nextSettingForSkill,
  parseTranslationTargetType,
  pickLanguagePair,
  resolveTranslationSkill,
  swapLanguagePair,
  toggleMultiTranslationState,
  ZH_EN_LANGUAGES,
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

  it('clears the pair while turning off and keeps the multi skill', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' }, 0, en),
    ).toEqual({ state: 0, skill: 3, source: '', target: '' })
    expect(
      nextSettingForSkill({ state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' }, 0, en),
    ).toEqual({ state: 0, skill: 4, source: '', target: '' })
  })

  it('turns a stored off row on with the picked skill', () => {
    expect(nextSettingForSkill({ state: 0, skill: 3, source: '', target: '' }, 2, en)).toEqual({
      state: 1,
      skill: 2,
      source: 'zh-CN',
      target: 'en-US',
    })
  })

  it('turns a stale off row on as Chinese-English instead of restoring its pair', () => {
    expect(
      nextSettingForSkill({ state: 0, skill: 4, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
        'ja-JP',
        'de-DE',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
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

  it('resets a partially supported pair to Chinese-English when the Qwen list shrinks', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
        'ja-JP',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
  })

  it('falls back to Chinese-English rather than the first alphabetical code when supported', () => {
    expect(
      initialLanguagePair({ state: 1, skill: 3, source: 'xx-XX', target: 'yy-YY' }, 3, [
        'af-ZA',
        'am-ET',
        'en-US',
        'zh-CN',
      ]),
    ).toEqual({ state: 1, skill: 3, source: 'zh-CN', target: 'en-US' })
  })

  it('keeps a pair both skills support when switching engines', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' }, 3, [
        'zh-CN',
        'en-US',
        'ja-JP',
        'de-DE',
      ]),
    ).toEqual({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' })
  })

  it('returns null when no second language is available for the multi skill', () => {
    expect(
      nextSettingForSkill({ state: 1, skill: 2, source: 'zh-CN', target: 'en-US' }, 3, ['fr-FR']),
    ).toBeNull()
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

  it('ignores a stale stored pair on an off row', () => {
    expect(
      initialLanguagePair({ state: 0, skill: 4, source: 'ar-JO', target: 'am-ET' }, 4, [
        'zh-CN',
        'en-US',
        'ar-JO',
      ]),
    ).toEqual({ state: 0, skill: 4, source: 'zh-CN', target: 'en-US' })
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

  it('normalizes an active pair the membership language list no longer supports', () => {
    expect(
      initialLanguagePair({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
  })

  it('resets a partially supported pair instead of keeping one surviving code', () => {
    expect(
      initialLanguagePair({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
        'ja-JP',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
  })

  it('keeps an active pair both engines support', () => {
    expect(
      initialLanguagePair({ state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
        'ja-JP',
        'de-DE',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'ja-JP', target: 'de-DE' })
  })
})

describe('toggleMultiTranslationState', () => {
  it('enables with the Chinese-English default', () => {
    expect(
      toggleMultiTranslationState({ state: 0, skill: 4, source: 'ja-JP', target: 'de-DE' }, 4, [
        'zh-CN',
        'en-US',
        'ja-JP',
        'de-DE',
      ]),
    ).toEqual({ state: 1, skill: 4, source: 'zh-CN', target: 'en-US' })
  })

  it('disables and drops the pair immediately', () => {
    expect(
      toggleMultiTranslationState({ state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' }, 3, [
        'zh-CN',
        'en-US',
        'ja-JP',
        'de-DE',
      ]),
    ).toEqual({ state: 0, skill: 3, source: 'zh-CN', target: 'en-US' })
  })

  it('never restores the previous pair across an off then on cycle', () => {
    const languages = ['zh-CN', 'en-US', 'ja-JP', 'de-DE']
    const off = toggleMultiTranslationState(
      { state: 1, skill: 3, source: 'ja-JP', target: 'de-DE' },
      3,
      languages,
    )
    const on = toggleMultiTranslationState(off, 3, languages)

    expect(on).toEqual({ state: 1, skill: 3, source: 'zh-CN', target: 'en-US' })
  })
})

describe('parseTranslationTargetType', () => {
  it('labels type 2 as the AI target and everything else as a friend', () => {
    expect(parseTranslationTargetType('2')).toBe('ai')
    expect(parseTranslationTargetType('0')).toBe('friend')
    expect(parseTranslationTargetType('1')).toBe('friend')
    expect(parseTranslationTargetType('')).toBe('friend')
    expect(parseTranslationTargetType('not-a-number')).toBe('friend')
    expect(parseTranslationTargetType(null)).toBe('friend')
  })
})

describe('resolveTranslationSkill', () => {
  it('reads a friend engine from membership and ignores the query', () => {
    expect(resolveTranslationSkill('friend', 3, '4')).toBe(3)
    expect(resolveTranslationSkill('friend', 4, '3')).toBe(4)
    expect(resolveTranslationSkill('friend', null, '3')).toBeNull()
  })

  it('reads an AI engine from the query and ignores membership', () => {
    expect(resolveTranslationSkill('ai', 3, '4')).toBe(4)
    expect(resolveTranslationSkill('ai', 4, ' 3 ')).toBe(3)
  })

  it('edits a legacy off row as Google', () => {
    expect(resolveTranslationSkill('ai', null, '0')).toBe(3)
  })

  it('rejects a missing AI skill param', () => {
    expect(resolveTranslationSkill('ai', 3, null)).toBeNull()
    expect(resolveTranslationSkill('ai', 3, '  ')).toBeNull()
  })

  it('rejects a query skill the multi editor cannot run', () => {
    for (const raw of ['1', '2', '5', 'x']) {
      expect(resolveTranslationSkill('ai', 3, raw)).toBeNull()
    }
  })
})
