<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { usePageBack } from '~/composables/usePageBack'
import { previewUrlHref, reloadPreview } from '~/utils/preview-url'
import FormFieldError from '~/components/FormFieldError.vue'

const BaseModal = defineAsyncComponent(() => import('~/components/BaseModal.vue'))

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    title: string
    back?: boolean
    onBack?: () => void
  }>(),
  { back: true },
)

const emit = defineEmits<{
  back: []
}>()

const { goBack } = usePageBack()

function onBackClick(): void {
  if (props.onBack) emit('back')
  else goBack()
}

const debugPreview = isWebviewDebug()
const urlDialogOpen = shallowRef(false)
const urlDraft = shallowRef('')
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
  <header
    class="sticky top-0 z-10 min-h-14 flex items-center bg-surface pt-[env(safe-area-inset-top,0px)]"
  >
    <div class="flex h-14 min-w-0 flex-1 items-center">
      <div class="flex w-24 flex-none items-center pl-7">
        <button
          v-if="back !== false"
          type="button"
          class="press h-11 w-11 flex items-center justify-center"
          :aria-label="t('nav.back')"
          @click="onBackClick"
        >
          <span class="i-ph-arrow-left text-xl text-text-primary" aria-hidden="true" />
        </button>
      </div>
      <slot v-if="$slots.default" />
      <button
        v-else-if="debugPreview"
        type="button"
        class="press page-title min-w-0 flex-1 truncate px-2 text-center"
        :title="title"
        aria-haspopup="dialog"
        @click="openUrlDialog"
      >
        {{ title }}
      </button>
      <h1 v-else class="page-title min-w-0 flex-1 truncate px-2 text-center" :title="title">
        {{ title }}
      </h1>
      <div
        v-if="$slots.action"
        class="flex min-w-[6rem] max-w-[45%] flex-none items-center justify-end overflow-hidden pl-2 pr-4"
      >
        <slot name="action" />
      </div>
      <div v-else-if="!$slots.default" class="w-24 flex-none" />
    </div>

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
      <FormFieldError :message="targetHref === null ? t('nav.previewUrlInvalid') : ''" />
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
