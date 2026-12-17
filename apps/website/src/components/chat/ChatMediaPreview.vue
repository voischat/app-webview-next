<script setup lang="ts">
import type { ChatPreviewState } from '~/components/chat/chat-preview'
import { computed, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { toChatDisplayUrl } from '~/weila/chat-urls'

const props = defineProps<{ state: ChatPreviewState }>()

const emit = defineEmits<{ close: [] }>()

const { t } = useI18n({ useScope: 'global' })

const mediaUrl = computed(() => {
  const state = props.state
  return state.kind === 'location' ? '' : toChatDisplayUrl(state.url)
})

const locationMapUrl = computed(() => {
  const state = props.state
  return state.kind === 'location' ? toChatDisplayUrl(state.location.mapUrl ?? '') : ''
})

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('close')
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  document.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-modal flex items-center justify-center bg-black/90 p-4"
      role="dialog"
      aria-modal="true"
      @click="emit('close')"
    >
      <button
        type="button"
        class="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white"
        :aria-label="t('chat.closePreview')"
        @click.stop="emit('close')"
      >
        <span class="i-ph-x text-xl" aria-hidden="true" />
      </button>
      <img
        v-if="state.kind === 'image'"
        :src="mediaUrl"
        alt=""
        class="max-h-full max-w-full cursor-default object-contain"
        @click.stop
      />
      <video
        v-else-if="state.kind === 'video'"
        :src="mediaUrl"
        :poster="state.poster"
        class="max-h-full max-w-full bg-black object-contain"
        controls
        autoplay
        playsinline
        @click.stop
      />
      <div
        v-else-if="state.kind === 'location'"
        class="w-full max-w-sm overflow-hidden rounded-large bg-surface-dialog text-text-primary"
        @click.stop
      >
        <img v-if="locationMapUrl" :src="locationMapUrl" alt="" class="h-60 w-full object-cover" />
        <div class="space-y-1 px-4 py-3">
          <div v-if="state.location.name" class="text-title-compact font-semibold">
            {{ state.location.name }}
          </div>
          <div v-if="state.location.address" class="text-2nd-body text-text-secondary">
            {{ state.location.address }}
          </div>
          <div class="text-small text-text-secondary">
            {{ state.location.latitude }}, {{ state.location.longitude }}
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
