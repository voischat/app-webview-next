<script setup lang="ts">
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    audioReady?: boolean
    pttStatus?: 'idle' | 'recording' | 'processing'
  }>(),
  {
    audioReady: true,
    pttStatus: 'idle',
  },
)

const draft = defineModel<string>({ required: true })

const emit = defineEmits<{
  pttStart: []
  pttStop: []
  pickFile: [file: File, kind: 'file' | 'image' | 'video']
  submit: []
}>()

const { t } = useI18n({ useScope: 'global' })
const weila = useWeilaUiI18n()

const imageInput = useTemplateRef<HTMLInputElement>('imageInput')
const videoInput = useTemplateRef<HTMLInputElement>('videoInput')
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')

const sendDisabled = computed(() => draft.value.trim().length === 0)

const pttLabel = computed(() =>
  props.pttStatus === 'recording' ? t('chat.pttRelease') : t('chat.pttHold'),
)

function pick(target: 'file' | 'image' | 'video'): void {
  const input =
    target === 'image' ? imageInput.value : target === 'video' ? videoInput.value : fileInput.value
  input?.click()
}

function onInputChanged(event: Event, kind: 'file' | 'image' | 'video'): void {
  const input = event.currentTarget
  if (!(input instanceof HTMLInputElement)) return
  const file = input.files?.[0]
  if (file) emit('pickFile', file, kind)
  input.value = ''
}

function onSubmit(): void {
  if (sendDisabled.value) return
  emit('submit')
}
</script>

<template>
  <footer class="flex-none bg-surface-elevated px-3 pt-2 pb-[env(safe-area-inset-bottom,0px)]">
    <p v-if="!audioReady" class="pb-1 text-center text-small text-text-secondary">
      {{ t('chat.audioUnavailable') }}
    </p>
    <div class="flex items-center space-x-2">
      <input
        v-model="draft"
        class="input-field min-w-0 flex-1"
        type="text"
        :placeholder="weila.t('chat.inputPlaceholder')"
        :aria-label="weila.t('chat.inputPlaceholder')"
        @keyup.enter="onSubmit"
      />
      <button
        type="button"
        class="flex-none rounded-small bg-primary px-3 py-2 text-body text-primary-text disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
        :aria-label="weila.t('chat.send')"
        :disabled="sendDisabled"
        @click="onSubmit"
      >
        {{ weila.t('chat.send') }}
      </button>
    </div>
    <div class="flex items-center pt-2">
      <button
        type="button"
        class="icon-button h-9 w-9 focus-visible:ring-2 focus-visible:ring-primary/40"
        :aria-label="weila.t('chat.sendImage')"
        @click="pick('image')"
      >
        <span class="i-ph-image text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon-button ml-2 h-9 w-9 focus-visible:ring-2 focus-visible:ring-primary/40"
        :aria-label="weila.t('chat.sendVideo')"
        @click="pick('video')"
      >
        <span class="i-ph-video-camera text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon-button ml-2 h-9 w-9 focus-visible:ring-2 focus-visible:ring-primary/40"
        :aria-label="weila.t('chat.sendFile')"
        @click="pick('file')"
      >
        <span class="i-ph-paperclip text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="ml-auto flex h-11 w-11 flex-none items-center justify-center rounded-full bg-surface-field text-text-primary disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-primary/40"
        :class="pttStatus === 'recording' ? 'bg-danger text-danger-text' : undefined"
        :aria-label="pttLabel"
        :disabled="!audioReady || pttStatus === 'processing'"
        @pointerdown.prevent="emit('pttStart')"
        @pointerup="emit('pttStop')"
        @pointerleave="emit('pttStop')"
        @pointercancel="emit('pttStop')"
      >
        <span
          :class="
            pttStatus === 'processing'
              ? 'i-ph-spinner animate-spin'
              : pttStatus === 'recording'
                ? 'i-ph-microphone'
                : 'i-ph-microphone-stage'
          "
          class="text-xl"
          aria-hidden="true"
        />
      </button>
    </div>
    <input
      ref="imageInput"
      type="file"
      accept="image/*"
      class="hidden"
      @change="onInputChanged($event, 'image')"
    />
    <input
      ref="videoInput"
      type="file"
      accept="video/*"
      class="hidden"
      @change="onInputChanged($event, 'video')"
    />
    <input ref="fileInput" type="file" class="hidden" @change="onInputChanged($event, 'file')" />
  </footer>
</template>
