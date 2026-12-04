<script setup lang="ts">
import { useQuery, useQueryCache } from '@pinia/colada'
import { useLocalStorage, useWindowScroll } from '@vueuse/core'
import { useRouteQuery } from '@vueuse/router'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import ResultModal from '~/components/ResultModal.vue'
import QueryState from '~/components/settings/QueryState.vue'
import TranslationEngineSelect from '~/components/settings/TranslationEngineSelect.vue'
import SearchField from '~/components/SearchField.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import { parseAccountId, useAccountId } from '~/composables/useAccountId'
import { usePageBack } from '~/composables/usePageBack'
import {
  initialLanguagePair,
  normalizeLanguagePair,
  pickLanguagePair,
  rememberEnginePair,
  restoreEnginePair,
  swapLanguagePair,
  translationCacheKey,
  type EnginePairCache,
} from '~/utils/translation-setting'
import {
  createTranslationLanguageOptions,
  filterTranslationLanguageOptions,
} from '~/utils/translation-language'
import {
  changeTranslationTarget,
  getTranslationLanguages,
  getTranslationTarget,
  isMultiTranslationSkill,
  TRANSLATION_SKILL,
  type MultiTranslationSkill,
  type TranslationSetting,
  type TranslationTarget,
  type TranslationTargetKind,
} from '~/utils/translation-api'

const props = defineProps<{
  kind: TranslationTargetKind
}>()

const { t, locale } = useI18n({ useScope: 'global' })
const {
  accountId,
  status: accountStatus,
  error: accountError,
  reload: reloadAccount,
} = useAccountId()
const queryCache = useQueryCache()
const { goBack } = usePageBack()

const prefix = props.kind === 'friends' ? 'friend' : 'group'
const idQuery = useRouteQuery<string | null>(`${prefix}-id`)
const targetId = computed(() => parseAccountId(idQuery.value))

// Native sends the target's type and skill. Skills 3 (standard) and 4
// (contextual) both open this editor; skill 0 opens it with translation off.
// The Chinese-English skills have their own editor. A missing param is not
// treated as 0, so callers that ignore this contract get the tip.
const typeQuery = useRouteQuery<string | null>(`${prefix}-type`)
const skillQuery = useRouteQuery<string | null>(`${prefix}-skill`)
const supported = computed(() => {
  if (skillQuery.value == null) return false
  const skill = Number(skillQuery.value)
  return skill === TRANSLATION_SKILL.off || isMultiTranslationSkill(skill)
})
// Type 2 is the AI translator, which has no on/off toggle here.
const isAiType = computed(() => Number(typeQuery.value) === 2)
const title = computed(() => (isAiType.value ? t('translation.aiTitle') : t('settings.title')))

const inputError = computed<Error | null>(() => {
  // While the read is pending the account is unknown, not invalid.
  if (accountStatus.value === 'pending') return null
  if (accountStatus.value === 'error') return accountError.value
  if (accountId.value == null) return new Error(t('translation.invalidLoginId'))
  if (targetId.value == null) return new Error(t('profile.notFound'))
  return null
})
const inputsReady = computed(() => accountStatus.value !== 'pending' && inputError.value == null)
// Pending account keeps loading; a settled entry without a supported skill is the tip.
const unsupported = computed(
  () => accountStatus.value !== 'pending' && inputError.value == null && !supported.value,
)

const step = shallowRef<'source' | 'target'>('source')
const search = shallowRef('')
const saving = shallowRef(false)
const resultError = shallowRef<string | null>(null)
const draft = shallowRef<TranslationSetting>({
  state: 1,
  skill:
    Number(skillQuery.value) === TRANSLATION_SKILL.multiContextual
      ? TRANSLATION_SKILL.multiContextual
      : TRANSLATION_SKILL.multiStandard,
  source: 'zh-CN',
  target: 'en-US',
})

/** The pair each engine last used, persisted per target so a reload restores it. */
const pairStore = useLocalStorage<Record<string, EnginePairCache>>(
  'vois.translation-engine-pairs.v1',
  {},
)
const cacheKey = computed(() => {
  const id = targetId.value
  return id == null ? '' : translationCacheKey(props.kind, id)
})
const pairCache = computed<EnginePairCache>(() => pairStore.value?.[cacheKey.value] ?? {})
function setPairCache(next: EnginePairCache): void {
  if (!cacheKey.value) return
  pairStore.value = { ...pairStore.value, [cacheKey.value]: next }
}

// The engine row edits the skill directly. Both stored skills are valid; a row
// written by an older build falls back to the standard engine.
const engine = computed<MultiTranslationSkill>({
  get: () =>
    draft.value.skill === TRANSLATION_SKILL.multiContextual
      ? TRANSLATION_SKILL.multiContextual
      : TRANSLATION_SKILL.multiStandard,
  set: (skill) => {
    if (draft.value.skill === skill) return
    rememberPairForCurrentEngine()
    const restored = restoreEnginePair(pairCache.value, skill, draft.value, [])
    draft.value = { ...draft.value, skill, ...restored }
    search.value = ''
  },
})

// The toggle is the stored `state`; the backend keeps skill 3 or 4 on an off
// row, so deriving the toggle from skill would show every reopened page as on.
const enabled = computed(() => draft.value.state === 1)

// The language list runs past 100 rows, so a tap beats a long flick back. The
// offset clears the fixed footer instead of sitting under it.
const BACK_TO_TOP_THRESHOLD = 600

const { y: scrollY } = useWindowScroll()
const showBackToTop = computed(() => scrollY.value > BACK_TO_TOP_THRESHOLD)

function backToTop(): void {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function loadItem(): Promise<TranslationTarget> {
  if (accountId.value == null) throw new Error(t('translation.invalidLoginId'))
  if (targetId.value == null) throw new Error(t('profile.notFound'))

  const found = await getTranslationTarget(props.kind, accountId.value, targetId.value)
  if (!found) throw new Error(t('profile.notFound'))
  return found
}

const itemQuery = useQuery({
  key: () => ['translation', 'multi', props.kind, accountId.value, targetId.value],
  query: loadItem,
  enabled: computed(() => inputsReady.value && supported.value),
})

interface TranslationLanguages {
  skill: MultiTranslationSkill
  languages: string[]
}

async function loadLanguages(skill: MultiTranslationSkill): Promise<TranslationLanguages> {
  return { skill, languages: await getTranslationLanguages(skill) }
}

// Keyed by the engine, so switching engines fetches the list for that engine.
const languagesQuery = useQuery({
  key: () => ['translation', 'multi-languages', accountId.value, engine.value] as const,
  query: () => loadLanguages(engine.value),
  enabled: computed(() => inputsReady.value && supported.value),
})

const item = computed(() => itemQuery.state.value.data ?? null)
const languagesPayload = computed(() => languagesQuery.state.value.data ?? null)
const viewStatus = computed(() => {
  if (inputError.value) return 'error'
  if (itemQuery.state.value.status !== 'success') return itemQuery.state.value.status
  return languagesQuery.state.value.status === 'error' ? 'error' : 'success'
})
const viewError = computed(
  () => inputError.value ?? itemQuery.state.value.error ?? languagesQuery.state.value.error,
)

async function retry(): Promise<void> {
  if (accountStatus.value === 'error' || inputError.value) await reloadAccount()
  else await Promise.all([itemQuery.refetch(), languagesQuery.refetch()])
}
// The backend clears source/target while translation is off, so seed a usable
// pair. Seeding is keyed by target, not one-shot: changing the route query to
// another friend reuses this component, and a background refetch of the same
// target must not discard the user's edit.
let seededFor: number | null = null
watch(
  item,
  (value) => {
    const id = targetId.value
    if (!value || id == null || seededFor === id) return
    seededFor = id
    const seeded = initialLanguagePair(value)
    const skill = isMultiTranslationSkill(seeded.skill)
      ? seeded.skill
      : TRANSLATION_SKILL.multiStandard
    const payload = languagesPayload.value
    draft.value =
      payload?.skill === skill
        ? normalizeLanguagePair({ ...seeded, skill }, payload.languages)
        : { ...seeded, skill }
    setPairCache(rememberEnginePair(pairCache.value, skill, draft.value))
    step.value = 'source'
    search.value = ''
  },
  { immediate: true },
)

// A list can also arrive after an engine switch; keep the pair inside it and
// remember the normalized pair so switching back restores a valid one.
watch(languagesPayload, (payload) => {
  if (!payload || payload.skill !== draft.value.skill) return
  const next = normalizeLanguagePair(draft.value, payload.languages)
  draft.value = next
  if (
    payload.languages.includes(next.source) &&
    payload.languages.includes(next.target) &&
    next.source !== next.target
  ) {
    setPairCache(rememberEnginePair(pairCache.value, payload.skill, next))
  }
})

const options = computed(() =>
  createTranslationLanguageOptions(languagesPayload.value?.languages ?? [], locale.value),
)
const visibleOptions = computed(() => filterTranslationLanguageOptions(options.value, search.value))
// The pair doubles as the tab list, so render both sides from one shape.
const sides = computed(() => [
  { key: 'source' as const, code: draft.value.source },
  { key: 'target' as const, code: draft.value.target },
])
const selectedCode = computed(() =>
  step.value === 'source' ? draft.value.source : draft.value.target,
)
const otherCode = computed(() =>
  step.value === 'source' ? draft.value.target : draft.value.source,
)
const otherLabel = computed(() =>
  t(step.value === 'source' ? 'translation.target' : 'translation.source'),
)

function languageName(code: string): string {
  return options.value.find((option) => option.code === code)?.name ?? code
}

function languageFlag(code: string): string {
  return options.value.find((option) => option.code === code)?.flag ?? '🌐'
}

function selectLanguage(code: string): void {
  draft.value = pickLanguagePair(draft.value, step.value, code)
  rememberPairForCurrentEngine()
}

function swapLanguages(): void {
  draft.value = swapLanguagePair(draft.value)
  rememberPairForCurrentEngine()
}

const languagesReady = computed(
  () => languagesPayload.value != null && languagesPayload.value.skill === draft.value.skill,
)
function rememberPairForCurrentEngine(): void {
  if (!isMultiTranslationSkill(draft.value.skill) || !languagesReady.value) return
  setPairCache(rememberEnginePair(pairCache.value, draft.value.skill, draft.value))
}
const pairValid = computed(() => {
  const payload = languagesPayload.value
  return (
    languagesReady.value &&
    payload != null &&
    payload.languages.includes(draft.value.source) &&
    payload.languages.includes(draft.value.target) &&
    draft.value.source !== draft.value.target
  )
})
const canFinish = computed(() => !languagesQuery.isPending.value && pairValid.value)

async function save(draft: TranslationSetting): Promise<boolean> {
  if (accountId.value == null || !item.value || saving.value) return false

  saving.value = true
  resultError.value = null
  try {
    await changeTranslationTarget(props.kind, accountId.value, item.value.id, draft)
    await queryCache.invalidateQueries({ key: ['translation'] })
    return true
  } catch (error) {
    resultError.value = error instanceof Error ? error.message : String(error)
    return false
  } finally {
    saving.value = false
  }
}

// The toggle is a setting of its own, so it persists on the spot instead of
// waiting for the footer button.
async function toggleEnabledAndSave(): Promise<void> {
  const next = { ...draft.value, state: enabled.value ? 0 : 1 }
  draft.value = next
  await save(next)
}

async function done(): Promise<void> {
  if (!canFinish.value) return
  if (await save(draft.value)) goBack()
}
</script>

<template>
  <div class="page">
    <PageHeader :title="title" />

    <main class="px-4 pb-28 pt-4">
      <p v-if="unsupported" class="py-12 text-center text-body text-text-secondary" role="status">
        {{ t('translation.unsupported') }}
      </p>

      <QueryState v-else :status="viewStatus" :error="viewError" @retry="retry">
        <template v-if="item">
          <div class="flex flex-col items-center py-4 text-center">
            <Avatar :name="item.name" :src="item.avatar" size="xl" />
            <span class="mt-3 text-header font-semibold">{{ item.name }}</span>
            <span v-if="item.number" class="mt-1 text-small text-text-secondary">
              {{ t('profile.userNumber', { id: item.number }) }}
            </span>
          </div>

          <div class="mt-4 card">
            <div v-if="!isAiType" class="min-h-12 flex items-center justify-between text-body">
              <span>{{ t('translation.enableTranslation') }}</span>
              <ToggleSwitch
                :checked="enabled"
                :disabled="saving"
                :aria-label="t('translation.enableTranslation')"
                @change="toggleEnabledAndSave"
              />
            </div>

            <div v-if="!isAiType" class="mt-2 min-h-12 flex items-center justify-between text-body">
              <span>{{ t('translation.engine') }}</span>
              <TranslationEngineSelect v-model="engine" :disabled="saving" />
            </div>

            <!-- The pair is the tab switcher: the highlighted card decides which
                 side the language list below edits, so no separate tab bar. -->
            <div class="mt-4 flex items-center space-x-2" :class="{ 'opacity-50': !enabled }">
              <template v-for="(side, index) in sides" :key="side.key">
                <button
                  type="button"
                  class="min-w-0 flex-1 rounded-standard px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
                  :class="
                    step === side.key
                      ? 'bg-primary text-primary-text'
                      : 'bg-surface-field text-text-primary'
                  "
                  :aria-pressed="step === side.key"
                  :disabled="!enabled"
                  @click="step = side.key"
                >
                  <span
                    class="block text-small"
                    :class="step === side.key ? 'opacity-80' : 'text-text-secondary'"
                  >
                    {{ t(`translation.${side.key}`) }}
                  </span>
                  <span class="flex items-center">
                    <span class="language-flag w-5 flex-none text-header" aria-hidden="true">
                      {{ languageFlag(side.code) }}
                    </span>
                    <span class="ml-1.5 min-w-0 truncate text-2nd-body font-medium">
                      {{ languageName(side.code) }}
                    </span>
                  </span>
                </button>

                <button
                  v-if="index === 0"
                  type="button"
                  class="h-10 w-10 flex flex-none items-center justify-center rounded-full bg-surface-muted text-text-secondary focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
                  :aria-label="t('translation.swapLanguages')"
                  :disabled="saving || !enabled"
                  @click="swapLanguages"
                >
                  <span
                    :class="isAiType ? 'i-ph-arrows-left-right' : 'i-ph-arrow-right'"
                    aria-hidden="true"
                  />
                </button>
              </template>
            </div>
          </div>

          <div class="mt-4 card overflow-hidden">
            <SearchField
              v-model="search"
              name="translation-language-search"
              autocomplete="off"
              :placeholder="t('translation.searchLanguages')"
              :disabled="!enabled || !languagesReady"
            />

            <p class="mt-4 text-2nd-body text-text-secondary">
              {{ t('translation.allLanguages') }}
            </p>

            <ul v-if="languagesReady" class="-mx-4 mt-2">
              <li v-for="option in visibleOptions" :key="option.code">
                <button
                  type="button"
                  class="min-h-14 w-full flex items-center rounded-standard px-4 text-left focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
                  :class="
                    option.code === selectedCode ? 'bg-surface-selected' : 'active:bg-surface-muted'
                  "
                  :aria-pressed="option.code === selectedCode"
                  :disabled="!enabled"
                  @click="selectLanguage(option.code)"
                >
                  <span class="language-flag w-5 flex-none text-header" aria-hidden="true">
                    {{ option.flag }}
                  </span>
                  <span class="ml-2 min-w-0 flex-1">
                    <span class="block truncate text-2nd-body font-medium">{{ option.name }}</span>
                    <span class="block truncate text-small text-text-secondary">
                      {{ option.nativeName }}
                    </span>
                  </span>
                  <span
                    v-if="option.code === otherCode"
                    class="ml-2 flex-none text-small text-text-secondary"
                  >
                    {{ otherLabel }}
                  </span>
                </button>
              </li>
            </ul>

            <p
              v-if="!languagesReady"
              class="py-8 text-center text-2nd-body text-text-secondary"
              role="status"
            >
              {{ t('translation.loading') }}
            </p>
            <p
              v-else-if="visibleOptions.length === 0"
              class="py-8 text-center text-2nd-body text-text-secondary"
              role="status"
            >
              {{ t('translation.noLanguagesFound') }}
            </p>
          </div>
        </template>
      </QueryState>
    </main>

    <button
      v-if="showBackToTop"
      type="button"
      class="fab fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+5.5rem)]"
      :aria-label="t('nav.backToTop')"
      @click="backToTop"
    >
      <span class="i-ph-arrow-up" aria-hidden="true" />
    </button>

    <footer
      v-if="supported && item"
      class="fixed inset-x-0 bottom-0 flex items-center space-x-3 bg-surface-elevated px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] pt-3"
    >
      <button type="button" class="btn-primary" :disabled="saving || !canFinish" @click="done">
        {{ saving ? t('translation.saving') : t('translation.done') }}
      </button>
    </footer>

    <ResultModal
      v-if="resultError"
      type="error"
      :message="resultError"
      @close="resultError = null"
    />
  </div>
</template>

<style scoped>
.language-flag {
  font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
}
</style>
