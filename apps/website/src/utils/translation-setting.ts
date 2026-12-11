import {
  isMultiTranslationSkill,
  TRANSLATION_SKILL,
  type MultiTranslationSkill,
  type TranslationSetting,
  type TranslationSkill,
} from '~/utils/translation-api'
import { translationLanguageSubtag } from '~/utils/translation-language'

export const ZH_EN_LANGUAGES: readonly [string, string] = ['zh-CN', 'en-US']

function distinctLanguages(languages: readonly string[]): string[] {
  return [...new Set(languages.filter(Boolean))]
}

function defaultLanguagePair(languages: readonly string[]) {
  const codes = distinctLanguages(languages)
  const supportsDefault = codes.includes('zh-CN') && codes.includes('en-US')
  if (codes.length >= 2 && !supportsDefault) return { source: codes[0], target: codes[1] }
  return { source: ZH_EN_LANGUAGES[0], target: ZH_EN_LANGUAGES[1] }
}

function breakApartPair(source: string, target: string) {
  if (source !== target) return { source, target }
  return { source, target: source === 'zh-CN' ? 'en-US' : 'zh-CN' }
}

function normalizeLanguagePair(source: string, target: string, languages: readonly string[]) {
  const pair = breakApartPair(source || ZH_EN_LANGUAGES[0], target || ZH_EN_LANGUAGES[1])
  const codes = distinctLanguages(languages)
  if (codes.length < 2) return pair
  return codes.includes(pair.source) && codes.includes(pair.target)
    ? pair
    : defaultLanguagePair(codes)
}

export function initialLanguagePair(
  setting: TranslationSetting,
  skill: MultiTranslationSkill = TRANSLATION_SKILL.google,
  languages: readonly string[] = [],
): TranslationSetting {
  if (setting.state === 0) {
    return { state: 0, skill, ...defaultLanguagePair(languages) }
  }
  return { state: 1, skill, ...normalizeLanguagePair(setting.source, setting.target, languages) }
}

export function toggleMultiTranslationState(
  current: TranslationSetting,
  skill: MultiTranslationSkill,
  languages: readonly string[] = [],
): TranslationSetting {
  return {
    state: current.state === 0 ? 1 : 0,
    skill,
    ...defaultLanguagePair(languages),
  }
}

export function nextSettingForSkill(
  current: TranslationSetting,
  nextSkill: TranslationSkill | 0,
  languageOptions: readonly string[],
): TranslationSetting | null {
  if (nextSkill === 0) {
    if (current.state === 0) return null
    return {
      state: 0,
      skill: isMultiTranslationSkill(current.skill) ? current.skill : TRANSLATION_SKILL.google,
      source: '',
      target: '',
    }
  }
  if (current.state === 1 && current.skill === nextSkill) return null

  if (nextSkill === TRANSLATION_SKILL.basicZhEn) {
    return { state: 1, skill: nextSkill, source: 'zh-CN', target: 'en-US' }
  }
  if (nextSkill === TRANSLATION_SKILL.premiumZhEn) {
    if (current.state === 0) {
      return { state: 1, skill: nextSkill, source: 'zh-CN', target: 'en-US' }
    }
    const fromEnglish = translationLanguageSubtag(current.source) === 'en'
    return {
      state: 1,
      skill: nextSkill,
      source: fromEnglish ? 'en-US' : 'zh-CN',
      target: fromEnglish ? 'zh-CN' : 'en-US',
    }
  }

  const codes = distinctLanguages(languageOptions)
  if (codes.length < 2) return null
  return {
    state: 1,
    skill: nextSkill,
    ...(current.state === 0
      ? defaultLanguagePair(codes)
      : normalizeLanguagePair(current.source, current.target, codes)),
  }
}

export function pickLanguagePair(
  current: TranslationSetting,
  field: 'source' | 'target',
  value: string,
): TranslationSetting {
  if (field === 'source') {
    return {
      ...current,
      source: value,
      target: value === current.target ? current.source : current.target,
    }
  }
  return {
    ...current,
    source: value === current.source ? current.target : current.source,
    target: value,
  }
}

export function swapLanguagePair(current: TranslationSetting): TranslationSetting {
  return { ...current, source: current.target, target: current.source }
}

export type TranslationTargetType = 'friend' | 'ai'

export function parseTranslationTargetType(value: string | null): TranslationTargetType {
  return Number(value) === 2 ? 'ai' : 'friend'
}

export function resolveTranslationSkill(
  targetType: TranslationTargetType,
  membershipSkill: MultiTranslationSkill | null,
  rawSkill: string | null,
): MultiTranslationSkill | null {
  if (targetType === 'friend') return membershipSkill

  const raw = String(rawSkill ?? '').trim()
  if (!raw) return null

  const skill = Number(raw)
  if (skill === TRANSLATION_SKILL.off) return TRANSLATION_SKILL.google
  return isMultiTranslationSkill(skill) ? skill : null
}
