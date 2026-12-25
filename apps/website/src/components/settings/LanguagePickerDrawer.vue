<script setup lang="ts">
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from '@ui-sdk/vue/drawer'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SearchField from '~/components/SearchField.vue'
import {
  createTranslationLanguageOptions,
  filterTranslationLanguageOptions,
} from '~/utils/translation-language'

const props = defineProps<{
  disabled?: boolean
  label: string
  languages: string[]
  title: string
}>()

const model = defineModel<string>({ required: true })
const { locale, t } = useI18n({ useScope: 'global' })
const open = shallowRef(false)
const query = shallowRef('')

const options = computed(() => createTranslationLanguageOptions(props.languages, locale.value))
const visibleOptions = computed(() => filterTranslationLanguageOptions(options.value, query.value))
const selectedOption = computed(() => options.value.find(({ code }) => code === model.value))

watch(open, (isOpen) => {
  if (isOpen) query.value = ''
})

function selectLanguage(code: string): void {
  model.value = code
  open.value = false
}
</script>

<template>
  <Drawer v-model:open="open">
    <span class="block text-2nd-body font-medium">{{ label }}</span>
    <DrawerTrigger
      class="mt-2 min-h-14 w-full touch-manipulation flex items-center rounded-standard bg-surface-field px-4 text-left text-text-primary transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-primary/40"
      :aria-label="`${label}: ${selectedOption?.name ?? model}`"
      :disabled="disabled"
    >
      <span class="language-flag w-5 flex-none text-header" aria-hidden="true">
        {{ selectedOption?.flag ?? '🌐' }}
      </span>
      <span class="ml-2 min-w-0 flex-1">
        <span
          class="block truncate text-2nd-body font-medium"
          :title="selectedOption?.name ?? model"
        >
          {{ selectedOption?.name ?? model }}
        </span>
        <span
          class="block truncate text-small text-text-secondary"
          :title="selectedOption?.nativeName ?? model"
        >
          {{ selectedOption?.nativeName ?? model }}
        </span>
      </span>
      <span v-if="!disabled" class="row-chevron ml-3" aria-hidden="true" />
    </DrawerTrigger>

    <DrawerBackdrop class="fixed inset-0 bg-black/35" />

    <DrawerContent
      class="relative h-[68vh] max-h-[640px] flex flex-col rounded-t-[20px] bg-surface-elevated pb-[env(safe-area-inset-bottom,0px)] text-text-primary shadow-xl focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <div
        data-slot="grip"
        class="mx-auto mt-2 h-1 w-8 flex-none rounded-full bg-fill"
        aria-hidden="true"
      />

      <header class="h-12 flex flex-none items-center px-4">
        <DrawerTitle class="min-w-0 flex-1 truncate text-header font-semibold" :title="title">
          {{ title }}
        </DrawerTitle>
        <DrawerDescription class="sr-only">
          {{ t('translation.chooseLanguageDescription') }}
        </DrawerDescription>
        <DrawerClose
          class="ml-3 h-10 w-10 touch-manipulation flex flex-none items-center justify-center rounded-full bg-surface-muted text-text-secondary transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-label="t('modal.close')"
        >
          <span class="i-ph-x" aria-hidden="true" />
        </DrawerClose>
      </header>

      <div class="flex-none px-4 py-2">
        <SearchField
          v-model="query"
          name="translation-language-search"
          inputmode="search"
          autocomplete="off"
          :placeholder="t('translation.searchLanguages')"
        />
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <ul v-if="visibleOptions.length">
          <li v-for="option in visibleOptions" :key="option.code">
            <button
              type="button"
              class="min-h-14 w-full touch-manipulation flex items-center px-4 text-left transition-colors duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
              :class="
                option.code === model ? 'bg-surface-selected' : 'bg-surface active:bg-surface-muted'
              "
              :aria-pressed="option.code === model"
              @click="selectLanguage(option.code)"
            >
              <span class="language-flag w-5 flex-none text-header" aria-hidden="true">
                {{ option.flag }}
              </span>
              <span class="ml-2 min-w-0 flex-1">
                <span class="block truncate text-2nd-body font-medium" :title="option.name">
                  {{ option.name }}
                </span>
                <span
                  class="block truncate text-small text-text-secondary"
                  :title="option.nativeName"
                >
                  {{ option.nativeName }}
                </span>
              </span>
            </button>
          </li>
        </ul>
        <p
          v-else
          class="px-4 py-10 text-center text-2nd-body text-text-secondary"
          role="status"
          aria-live="polite"
        >
          {{ t('translation.noLanguagesFound') }}
        </p>
      </div>

      <span class="absolute inset-x-0 top-full h-12 bg-surface-elevated" aria-hidden="true" />
    </DrawerContent>
  </Drawer>
</template>

<style scoped>
.language-flag {
  font-family: 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif;
}
</style>
