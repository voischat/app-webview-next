<script setup lang="ts">
import { useQuery, useQueryCache } from '@pinia/colada'
import { useDocumentVisibility, useWindowScroll } from '@vueuse/core'
import { useRouteQuery } from '@vueuse/router'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import PageHeader from '~/components/PageHeader.vue'
import ResultModal from '~/components/ResultModal.vue'
import QueryState from '~/components/settings/QueryState.vue'
import SearchField from '~/components/SearchField.vue'
import ToggleSwitch from '~/components/ToggleSwitch.vue'
import { parseAccountId, useAccountId } from '~/composables/useAccountId'
import { usePageBack } from '~/composables/usePageBack'
import {
  initialLanguagePair,
  parseTranslationTargetType,
  pickLanguagePair,
  resolveTranslationSkill,
  swapLanguagePair,
  toggleMultiTranslationState,
} from '~/utils/translation-setting'
import {
  createTranslationLanguageOptions,
  filterTranslationLanguageOptions,
} from '~/utils/translation-language'
import {
  changeTranslationTarget,
  getTranslationLanguages,
  getTranslationMembership,
  getTranslationTarget,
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

const typeQuery = useRouteQuery<string | null>(`${prefix}-type`)
const skillQuery = useRouteQuery<string | null>(`${prefix}-skill`)
const targetType = computed(() => parseTranslationTargetType(typeQuery.value))
const title = computed(() =>
  targetType.value === 'ai' ? t('translation.aiTitle') : t('settings.title'),
)

const inputError = computed<Error | null>(() => {
  // While the read is pending the account is unknown, not invalid.
  if (accountStatus.value === 'pending') return null
  if (accountStatus.value === 'error') return accountError.value
  if (accountId.value == null) return new Error(t('translation.invalidLoginId'))
  if (targetId.value == null) return new Error(t('profile.notFound'))
  return null
})
const inputsReady = computed(() => accountStatus.value !== 'pending' && inputError.value == null)

const membershipQuery = useQuery({
  key: () => ['translation-membership', accountId.value],
  query: () => {
    const id = accountId.value
    if (id == null) throw new Error(t('translation.invalidLoginId'))
    return getTranslationMembership(id)
  },
  enabled: computed(() => inputsReady.value && targetType.value === 'friend'),
})

const membershipSettled = computed(() => membershipQuery.state.value.status === 'success')
const sourceSettled = computed(
  () => inputsReady.value && (targetType.value === 'ai' || membershipSettled.value),
)
const editorSkill = computed(() =>
  sourceSettled.value
    ? resolveTranslationSkill(
        targetType.value,
        membershipQuery.state.value.data?.skill ?? null,
        skillQuery.value,
      )
    : null,
)
const supported = computed(() => editorSkill.value !== null)
const unsupported = computed(() => sourceSettled.value && !supported.value)

const step = shallowRef<'source' | 'target'>('source')
const search = shallowRef('')
const saving = shallowRef(false)
const resultError = shallowRef<string | null>(null)
const draft = shallowRef<TranslationSetting>({
  state: 1,
  skill: TRANSLATION_SKILL.google,
  source: 'zh-CN',
  target: 'en-US',
})

// The toggle is the stored `state`; the backend keeps a multi skill (3 or 4)
// on an off row, so deriving the toggle from skill would show a reopened page
// as on.
const enabled = computed(() => draft.value.state === 1)

// The language list runs past 100 rows, so a tap beats a long flick back. The
// offset clears the fixed footer instead of sitting under it.
const BACK_TO_TOP_THRESHOLD = 600

const { y: scrollY } = useWindowScroll()
const showBackToTop = computed(() => scrollY.value > BACK_TO_TOP_THRESHOLD)

function backToTop(): void {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function load(): Promise<{
  item: TranslationTarget
  languages: string[]
  skill: MultiTranslationSkill
}> {
  if (accountId.value == null) throw new Error(t('translation.invalidLoginId'))
  if (targetId.value == null) throw new Error(t('profile.notFound'))
  const skill = editorSkill.value
  if (skill === null) throw new Error(t('translation.unsupported'))

  const [item, languages] = await Promise.all([
    getTranslationTarget(props.kind, accountId.value, targetId.value),
    getTranslationLanguages(skill),
  ])
  if (!item) throw new Error(t('profile.notFound'))
  return { item, languages, skill }
}

const editorQuery = useQuery({
  key: () => [
    'translation',
    'multi',
    props.kind,
    accountId.value,
    targetId.value,
    editorSkill.value,
  ],
  query: load,
  enabled: supported,
})

const editorData = computed(() => editorQuery.state.value.data ?? null)
const item = computed(() => editorData.value?.item ?? null)
const languages = computed(() => editorData.value?.languages ?? [])
const viewStatus = computed(() => {
  if (inputError.value) return 'error'
  if (!inputsReady.value) return 'pending'
  if (targetType.value === 'friend' && !membershipSettled.value) {
    return membershipQuery.state.value.status
  }
  return editorQuery.state.value.status
})
const viewError = computed(
  () =>
    inputError.value ??
    (targetType.value === 'friend' ? membershipQuery.state.value.error : null) ??
    editorQuery.state.value.error,
)

async function retry(): Promise<void> {
  if (accountStatus.value === 'error' || inputError.value) await reloadAccount()
  else if (targetType.value === 'friend' && membershipQuery.state.value.status === 'error')
    await membershipQuery.refetch()
  else await editorQuery.refetch()
}

const visibility = useDocumentVisibility()
watch(visibility, (value) => {
  if (value === 'visible' && inputsReady.value && targetType.value === 'friend') {
    void membershipQuery.refetch()
  }
})

let seededFor: string | null = null
watch(
  editorData,
  (data) => {
    const id = targetId.value
    if (!data || id == null || data.item.id !== id) return
    const key = `${props.kind}:${accountId.value}:${data.item.id}:${data.skill}`
    if (seededFor === key) return
    seededFor = key
    draft.value = initialLanguagePair(data.item, data.skill, data.languages)
    step.value = 'source'
    search.value = ''
  },
  { immediate: true },
)

const options = computed(() => createTranslationLanguageOptions(languages.value, locale.value))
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
}

function swapLanguages(): void {
  draft.value = swapLanguagePair(draft.value)
}

// This page edits whichever multi-language engine the membership grants; the
// save stamps the engine whose language list the draft was normalized against,
// not a possibly newer membership read.
async function save(nextDraft: TranslationSetting): Promise<boolean> {
  const skill = editorData.value?.skill
  if (accountId.value == null || !item.value || skill == null || saving.value) return false

  saving.value = true
  resultError.value = null
  try {
    await changeTranslationTarget(props.kind, accountId.value, item.value.id, {
      ...nextDraft,
      skill,
    })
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
  const skill = editorData.value?.skill
  if (skill == null || saving.value) return

  const previous = draft.value
  const next = toggleMultiTranslationState(previous, skill, languages.value)
  draft.value = next
  if (next.state === 1) step.value = 'source'
  if (!(await save(next))) draft.value = previous
}

async function done(): Promise<void> {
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
            <div
              v-if="targetType !== 'ai'"
              class="min-h-12 flex items-center justify-between text-body"
            >
              <span>{{ t('translation.enableTranslation') }}</span>
              <ToggleSwitch
                :checked="enabled"
                :disabled="saving"
                :aria-label="t('translation.enableTranslation')"
                @change="toggleEnabledAndSave"
              />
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
                    :class="targetType === 'ai' ? 'i-ph-arrows-left-right' : 'i-ph-arrow-right'"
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
              :disabled="!enabled"
            />

            <p class="mt-4 text-2nd-body text-text-secondary">
              {{ t('translation.allLanguages') }}
            </p>

            <ul class="-mx-4 mt-2">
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
              v-if="visibleOptions.length === 0"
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
      <button type="button" class="btn-primary" :disabled="saving" @click="done">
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
