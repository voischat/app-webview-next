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

/**
 * The pair an off row or a fresh enable starts from. A skill that supports the
 * Chinese-English pair uses it; a shrinking language list (Qwen) falls back to
 * its first two codes so the selection stays valid.
 */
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

/**
 * Seed the editor from a stored setting. An off row never restores its stored
 * pair: turning translation back on must start from the Chinese-English default,
 * so the stale pair is ignored. `state` survives the seed because the page
 * derives its enable toggle from it.
 */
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

/**
 * The inline toggle on the multi-language page. Off keeps the skill for the
 * next enable but drops the pair from view; on always starts from the default
 * Chinese-English direction, so a previous selection is never restored.
 */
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

/**
 * Pure helpers shared between the inline profile editor and the modal-driven
 * member editor. Both surfaces need the same language normalization when the
 * user picks a different skill or swaps a source/target, so we keep the rules
 * here instead of duplicating the if/else ladder in each component.
 *
 * `nextSkill` 0 is the editors' off mode: off is a `state`, not a skill, and an
 * off write carries no language pair.
 */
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

/**
 * Picking the current target as the new source (or vice versa) would create
 * a same-language pair, so swap the two values instead of saving as-is.
 */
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
