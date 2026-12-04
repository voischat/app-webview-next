import type {
  MultiTranslationSkill,
  TranslationSetting,
  TranslationSkill,
  TranslationTargetKind,
} from '~/utils/translation-api'
import { isMultiTranslationSkill, TRANSLATION_SKILL } from '~/utils/translation-api'
import { translationLanguageSubtag } from '~/utils/translation-language'

/** The two fixed languages available when the user is in the Chinese-English skill (skill=2). */
export const ZH_EN_LANGUAGES: readonly string[] = ['zh-CN', 'en-US']

/**
 * The four rows both editors show. The multilingual row covers skills 3 and 4:
 * the row is the same editor, only the engine differs.
 */
export const TRANSLATION_MODES = [
  { id: 'off', state: 0, labelKey: 'translation.skills.off' },
  { id: 'basic', state: 1, skill: 1, labelKey: 'translation.skills.basic' },
  { id: 'premiumZhEn', state: 1, skill: 2, labelKey: 'translation.skills.premiumZhEn' },
  { id: 'multi', state: 1, labelKey: 'translation.skills.premiumMulti' },
] as const

export type TranslationMode = (typeof TRANSLATION_MODES)[number]

/** Whether a setting belongs to the mode row; 3 and 4 both select the multi row. */
export function isModeSelected(setting: TranslationSetting | null, mode: TranslationMode): boolean {
  if (!setting) return false
  if (mode.id === 'off') return setting.state === 0
  if (setting.state !== 1) return false
  return mode.id === 'multi' ? isMultiTranslationSkill(setting.skill) : setting.skill === mode.skill
}

/** The skill to apply when the user picks a mode; multi keeps the current engine. */
export function nextSkillForMode(
  mode: TranslationMode,
  current: TranslationSetting,
): TranslationSkill | 0 {
  if (mode.id === 'off') return TRANSLATION_SKILL.off
  if (mode.id === 'multi') {
    return isMultiTranslationSkill(current.skill) ? current.skill : TRANSLATION_SKILL.multiStandard
  }
  return mode.skill
}

/**
 * Seed the multi-language editor from a stored setting. The backend clears the
 * pair while translation is off, so source/target need a fallback before the
 * user picks. `state` survives the seed because the page derives its enable
 * toggle from it.
 */
export function initialLanguagePair(setting: TranslationSetting): TranslationSetting {
  const from = setting.source || ZH_EN_LANGUAGES[0]
  const to = setting.target || ZH_EN_LANGUAGES[1]
  if (from !== to) return { ...setting, source: from, target: to }
  return { ...setting, source: from, target: from === 'zh-CN' ? 'en-US' : 'zh-CN' }
}

/**
 * Keeps the current pair when both codes are offered and differ. Otherwise it
 * keeps a supported source and finds a different target, or the first two
 * languages when the source is unsupported. A list that cannot form a pair
 * leaves the setting untouched.
 */
export function normalizeLanguagePair(
  setting: TranslationSetting,
  languages: readonly string[],
): TranslationSetting {
  const options = languages.filter(Boolean)
  if (
    options.includes(setting.source) &&
    options.includes(setting.target) &&
    setting.source !== setting.target
  ) {
    return setting
  }

  const source = options.includes(setting.source) ? setting.source : options[0]
  const target = source == null ? undefined : options.find((code) => code !== source)
  if (!source || !target) return setting
  return { ...setting, source, target }
}

/** The pair one engine remembers while the user tries another engine. */
export interface EnginePair {
  source: string
  target: string
}

export type EnginePairCache = Partial<Record<MultiTranslationSkill, EnginePair>>

/** One persisted cache entry per friend or group. */
export function translationCacheKey(kind: TranslationTargetKind, targetId: number): string {
  return `${kind}:${targetId}`
}

/** Store the pair for the engine that produced it; a new object keeps the cache immutable. */
export function rememberEnginePair(
  cache: EnginePairCache,
  skill: MultiTranslationSkill,
  pair: EnginePair,
) {
  return {
    ...cache,
    [skill]: { source: pair.source, target: pair.target },
  } satisfies EnginePairCache
}

/**
 * The pair to show after switching to `skill`: its cached pair when one exists,
 * otherwise the current pair. The new engine's list may not offer the cached
 * codes, so normalize against it; an empty list leaves the pair untouched.
 */
export function restoreEnginePair(
  cache: Readonly<EnginePairCache>,
  skill: MultiTranslationSkill,
  current: EnginePair,
  languages: readonly string[],
): EnginePair {
  const pair = cache[skill] ?? current
  const normalized = normalizeLanguagePair({ state: 1, skill, ...pair }, languages)
  return { source: normalized.source, target: normalized.target }
}

/**
 * Pure helpers shared between the inline profile editor and the modal-driven
 * member editor. Both surfaces need the same language normalization when the
 * user picks a different skill or swaps a source/target, so we keep the rules
 * here instead of duplicating the if/else ladder in each component.
 *
 * `nextSkill` 0 is the editors' off mode: off is a `state`, not a skill, and an
 * off row keeps both the skill the editor would switch back on with and the
 * language pair, so turning translation off does not lose the selection.
 */
export function nextSettingForSkill(
  current: TranslationSetting,
  nextSkill: TranslationSkill | 0,
  languageOptions: readonly string[],
): TranslationSetting | null {
  if (nextSkill === TRANSLATION_SKILL.off) {
    if (current.state === 0) return null
    return {
      state: 0,
      skill: isMultiTranslationSkill(current.skill)
        ? current.skill
        : TRANSLATION_SKILL.multiStandard,
      source: current.source,
      target: current.target,
    }
  }
  if (current.state === 1 && current.skill === nextSkill) return null

  if (nextSkill === TRANSLATION_SKILL.basicZhEn) {
    return {
      state: 1,
      skill: TRANSLATION_SKILL.basicZhEn,
      source: 'zh-CN',
      target: 'en-US',
    }
  }
  if (nextSkill === TRANSLATION_SKILL.premiumZhEn) {
    const source = translationLanguageSubtag(current.source) === 'en' ? 'en-US' : 'zh-CN'
    return {
      state: 1,
      skill: TRANSLATION_SKILL.premiumZhEn,
      source,
      target: source === 'zh-CN' ? 'en-US' : 'zh-CN',
    }
  }

  const options = [...new Set(languageOptions.filter(Boolean))]
  if (options.length < 2) return null
  return normalizeLanguagePair({ ...current, state: 1, skill: nextSkill }, options)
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
