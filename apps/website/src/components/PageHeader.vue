<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { usePageBack } from '~/composables/usePageBack'
import { previewUrlHref, reloadPreview } from '~/utils/preview-url'

// Debug-preview only. Loading it lazily keeps the dialog runtime out of the
// shared PageHeader chunk that every route pulls in.
const BaseModal = defineAsyncComponent(() => import('~/components/BaseModal.vue'))

const { t } = useI18n()

withDefaults(
  defineProps<{
    title: string
    /**
     * Opt-out flag for the native tab roots: only a page that passes `:back="false"`
     * hides the arrow. The default is kept next to the `back !== false` guard below:
     * Vue casts an absent Boolean prop to `false`, so without the default a page that
     * merely forgets the prop would lose its arrow.
     */
    back?: boolean
  }>(),
  { back: true },
)

const { goBack } = usePageBack()

const debugPreview = isWebviewDebug()
const urlDialogOpen = shallowRef(false)
/** The whole URL is one text field, so path, query and hash are all editable. */
const urlDraft = shallowRef('')
// Read when the dialog opens and never updated after: a confirm replaces the page.
const currentUrl = shallowRef<URL | null>(null)
const urlInput = useTemplateRef<HTMLInputElement>('urlInput')

const targetHref = computed(() =>
  currentUrl.value === null ? null : previewUrlHref(urlDraft.value, currentUrl.value),
)

function openUrlDialog(): void {
  currentUrl.value = new URL(window.location.href)
  urlDraft.value = window.location.href
  urlDialogOpen.value = true
  void nextTick(() => urlInput.value?.focus())
}

function confirmUrl(): void {
  if (targetHref.value !== null) window.location.replace(targetHref.value)
}
</script>

<template>
  <header class="sticky top-0 z-10 h-14 flex items-center justify-center bg-surface">
    <button
      v-if="back !== false"
      type="button"
      class="absolute left-7 top-1/2 -translate-y-1/2 flex items-center justify-center w-11 h-11"
      :aria-label="t('nav.back')"
      @click="goBack()"
    >
      <span class="i-ph-arrow-left text-xl text-text-primary" aria-hidden="true" />
    </button>
    <button
      v-if="debugPreview"
      type="button"
      class="page-title"
      aria-haspopup="dialog"
      @click="openUrlDialog"
    >
      {{ title }}
    </button>
    <h1 v-else class="page-title">
      {{ title }}
    </h1>
    <slot name="action" />

    <BaseModal
      v-if="urlDialogOpen"
      :title="t('nav.editPreviewUrl')"
      @cancel="urlDialogOpen = false"
    >
      <div class="flex items-start space-x-2">
        <input
          ref="urlInput"
          v-model="urlDraft"
          class="input-field min-w-0 flex-1"
          type="text"
          inputmode="url"
          autocapitalize="off"
          autocomplete="off"
          spellcheck="false"
          :aria-label="t('nav.previewUrl')"
          @keyup.enter="confirmUrl"
        />
        <button
          type="button"
          class="icon-button h-11 w-11 flex-none bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-label="t('nav.reloadWebview')"
          @click="reloadPreview"
        >
          <span class="i-ph-arrows-clockwise text-xl" aria-hidden="true" />
        </button>
      </div>
      <p v-if="targetHref === null" class="mt-2 text-small text-danger" role="alert">
        {{ t('nav.previewUrlInvalid') }}
      </p>
      <template #footer>
        <div class="flex space-x-3">
          <button
            type="button"
            class="modal-action bg-surface-field text-text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
            @click="urlDialogOpen = false"
          >
            {{ t('modal.cancel') }}
          </button>
          <button
            type="button"
            class="modal-action bg-primary text-primary-text focus-visible:ring-2 focus-visible:ring-primary/40"
            :disabled="targetHref === null"
            @click="confirmUrl"
          >
            {{ t('modal.confirm') }}
          </button>
        </div>
      </template>
    </BaseModal>
  </header>
</template>
