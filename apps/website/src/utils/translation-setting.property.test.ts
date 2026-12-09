import fc from 'fast-check'
import { describe, expect, test } from 'vite-plus/test'
import type { MultiTranslationSkill, TranslationSetting } from './translation-api'
import {
  initialLanguagePair,
  nextSettingForSkill,
  toggleMultiTranslationState,
} from './translation-setting'

const code = fc.stringMatching(/^[a-z]{2}-[A-Z]{2}$/)
const languages = fc.uniqueArray(code, { maxLength: 6 })
const usableLanguages = languages.filter((list) => list.length >= 2)
const multiSkill = fc.constantFrom<MultiTranslationSkill>(3, 4)
const setting: fc.Arbitrary<TranslationSetting> = fc.record({
  state: fc.constantFrom<0 | 1>(0, 1),
  skill: fc.constantFrom(1, 2, 3, 4),
  source: code,
  target: code,
})
const zhEn = fc.constant(['zh-CN', 'en-US'])

function expectUsablePair(result: TranslationSetting, list: readonly string[]): void {
  expect(result.source).not.toBe(result.target)
  expect(list).toContain(result.source)
  expect(list).toContain(result.target)
}

describe('initialLanguagePair properties', () => {
  test('always yields a usable pair from the skill list', () => {
    fc.assert(
      fc.property(setting, multiSkill, usableLanguages, (stored, skill, list) => {
        const result = initialLanguagePair(stored, skill, list)
        expect(result.state).toBe(stored.state)
        expect(result.skill).toBe(skill)
        expectUsablePair(result, list)
      }),
    )
  })

  test('is idempotent', () => {
    fc.assert(
      fc.property(setting, multiSkill, usableLanguages, (stored, skill, list) => {
        const once = initialLanguagePair(stored, skill, list)
        expect(initialLanguagePair(once, skill, list)).toEqual(once)
      }),
    )
  })

  test('never restores a stored pair on an off row', () => {
    fc.assert(
      fc.property(code, code, multiSkill, (source, target, skill) => {
        const result = initialLanguagePair({ state: 0, skill, source, target }, skill, [
          'zh-CN',
          'en-US',
        ])
        expect(result).toMatchObject({ source: 'zh-CN', target: 'en-US' })
      }),
    )
  })
})

describe('toggleMultiTranslationState properties', () => {
  test('flips the state and always uses the Chinese-English default', () => {
    fc.assert(
      fc.property(setting, multiSkill, zhEn, (stored, skill, list) => {
        const result = toggleMultiTranslationState(stored, skill, list)
        expect(result.state).toBe(stored.state === 0 ? 1 : 0)
        expect(result).toMatchObject({ source: 'zh-CN', target: 'en-US' })
      }),
    )
  })

  test('never restores the previous pair across an off/on cycle', () => {
    fc.assert(
      fc.property(
        setting.filter((value) => value.state === 1),
        multiSkill,
        zhEn,
        (stored, skill, list) => {
          const off = toggleMultiTranslationState(stored, skill, list)
          expect(off.state).toBe(0)
          const on = toggleMultiTranslationState(off, skill, list)
          expect(on).toMatchObject({ state: 1, source: 'zh-CN', target: 'en-US' })
        },
      ),
    )
  })
})

describe('nextSettingForSkill properties', () => {
  test('an off write carries no pair and keeps a multi skill', () => {
    fc.assert(
      fc.property(
        setting.filter((value) => value.state === 1),
        multiSkill,
        (stored, skill) => {
          const next = nextSettingForSkill({ ...stored, skill }, 0, [])
          expect(next).toMatchObject({ state: 0, skill, source: '', target: '' })
        },
      ),
    )
  })

  test('enabling from off starts Chinese-English for either engine', () => {
    fc.assert(
      fc.property(
        setting.filter((value) => value.state === 0),
        multiSkill,
        (stored, skill) => {
          const next = nextSettingForSkill({ ...stored, state: 0 }, skill, ['zh-CN', 'en-US'])
          expect(next).toMatchObject({ state: 1, skill, source: 'zh-CN', target: 'en-US' })
        },
      ),
    )
  })

  test('switching engines keeps the pair usable for the new list', () => {
    fc.assert(
      fc.property(
        setting.filter((value) => value.state === 1),
        multiSkill,
        usableLanguages,
        (stored, skill, list) => {
          const next = nextSettingForSkill(stored, skill, list)
          if (next === null) return
          expectUsablePair(next, list)
        },
      ),
    )
  })
})
