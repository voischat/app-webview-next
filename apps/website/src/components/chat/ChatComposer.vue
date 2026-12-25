<script setup lang="ts">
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

function onEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  onSubmit()
}
</script>

<template>
  <footer class="relative flex-none bg-surface px-3 pt-2 pb-[env(safe-area-inset-bottom,0px)]">
    <p
      v-if="!audioReady"
      class="pointer-events-none absolute bottom-full left-0 right-0 pb-1 text-center text-small text-text-secondary"
    >
      {{ t('chat.audioUnavailable') }}
    </p>
    <div class="flex items-center space-x-2">
      <input
        v-model="draft"
        class="h-10 min-w-0 flex-1 rounded-full border! border-solid! border-chat-accent-deep! bg-surface-input px-4 text-body text-text-primary"
        type="text"
        enterkeyhint="send"
        :placeholder="t('chat.inputPlaceholder')"
        :aria-label="t('chat.inputPlaceholder')"
        @keydown.enter="onEnter"
      />
      <button
        type="button"
        class="flex h-10 w-14 flex-none items-center justify-center rounded-full bg-chat-accent text-chat-accent-text transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-chat-accent/40 motion-reduce:transition-none"
        :aria-label="t('chat.send')"
        :disabled="sendDisabled"
        @click="onSubmit"
      >
        <span class="i-ph-paper-plane-tilt text-xl" aria-hidden="true" />
      </button>
    </div>
    <div class="flex items-center pt-2">
      <button
        type="button"
        class="icon-button h-9 w-9 focus-visible:ring-2 focus-visible:ring-chat-accent/40"
        :aria-label="t('chat.sendImage')"
        @click="pick('image')"
      >
        <span class="i-ph-image text-xl" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="icon-button ml-2 h-9 w-9 focus-visible:ring-2 focus-visible:ring-chat-accent/40"
        :aria-label="t('chat.sendFile')"
        @click="pick('file')"
      >
        <span class="i-ph-file text-xl" aria-hidden="true" />
      </button>
    </div>
    <button
      type="button"
      class="absolute bottom-full right-4 mb-3 flex h-14 w-14 flex-none touch-none select-none items-center justify-center rounded-full transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-chat-accent/40 motion-reduce:transition-none [-webkit-touch-callout:none]"
      :class="
        pttStatus === 'recording'
          ? 'bg-danger text-danger-text'
          : 'bg-chat-accent text-chat-accent-text'
      "
      :aria-label="pttLabel"
      :disabled="!audioReady || pttStatus === 'processing'"
      @pointerdown.prevent="emit('pttStart')"
      @pointerup="emit('pttStop')"
      @pointerleave="emit('pttStop')"
      @pointercancel="emit('pttStop')"
      @contextmenu.prevent
    >
      <span
        :class="pttStatus === 'processing' ? 'i-ph-spinner animate-spin' : 'i-ph-microphone'"
        class="text-2xl"
        aria-hidden="true"
      />
    </button>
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
