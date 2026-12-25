<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { calculateAudioDuration, WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const BAR_HEIGHTS_PX = [6, 14, 8, 18, 10, 6, 16, 8, 20, 12, 6, 14, 8, 18, 10, 7]

const props = withDefaults(
  defineProps<{
    message: WL_IDbMsgData
    paused?: boolean
    playing?: boolean
    progressMs?: number | null
    self?: boolean
  }>(),
  {
    paused: false,
    playing: false,
    progressMs: null,
    self: false,
  },
)

const emit = defineEmits<{ play: [message: WL_IDbMsgData] }>()

const { t } = useI18n({ useScope: 'global' })

const durationSeconds = computed(() => {
  const message = props.message
  if (message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_AUDIO_TYPE) {
    return calculateAudioDuration(message.audioData.frameCount)
  }
  if (message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_PTT_TYPE) {
    return calculateAudioDuration(message.pttData.frameCount)
  }
  return 0
})

const durationLabel = computed(() =>
  durationSeconds.value > 0 ? `${Math.floor(durationSeconds.value)}"` : '',
)

const playedBarCount = computed(() => {
  if (!props.playing) return BAR_HEIGHTS_PX.length
  const totalMs = durationSeconds.value * 1000
  if (props.progressMs === null || totalMs <= 0) return 0
  const ratio = Math.min(Math.max(props.progressMs / totalMs, 0), 1)
  return Math.floor(ratio * BAR_HEIGHTS_PX.length)
})

const animating = computed(() => props.playing && !props.paused)
</script>

<template>
  <button
    type="button"
    class="flex h-9 w-9 flex-none items-center justify-center rounded-full border-2 transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-chat-accent/40 motion-reduce:transition-none"
    :class="
      self
        ? 'border-chat-accent-text text-chat-accent-text'
        : 'border-text-primary text-text-primary'
    "
    :aria-label="playing && !paused ? t('chat.audioPause') : t('chat.audioPlay')"
    @click="emit('play', message)"
  >
    <span
      :class="playing && !paused ? 'i-ph-pause' : 'i-ph-play'"
      class="text-lg"
      aria-hidden="true"
    />
  </button>
  <span class="ml-2 flex h-6 items-center space-x-0.5" aria-hidden="true">
    <span
      v-for="(height, index) in BAR_HEIGHTS_PX"
      :key="index"
      class="chat-audio-bar w-[3px] rounded-full"
      :class="[
        self ? 'bg-chat-accent-text' : 'bg-text-primary',
        index < playedBarCount ? 'opacity-100' : 'opacity-40',
        animating ? 'chat-audio-bar-playing' : undefined,
      ]"
      :style="{
        height: `${height}px`,
        animationDelay: `-${index * 0.1}s`,
      }"
    />
  </span>
  <span v-if="durationLabel" class="ml-2 flex-none font-medium">
    {{ durationLabel }}
  </span>
</template>

<style>
.chat-audio-bar {
  transform-origin: center;
  animation: chat-audio-wave 0.8s ease-in-out infinite;
  animation-play-state: paused;
}

.chat-audio-bar-playing {
  animation-play-state: running;
}

@media (prefers-reduced-motion: reduce) {
  .chat-audio-bar {
    animation: none;
  }
}

@keyframes chat-audio-wave {
  0%,
  100% {
    transform: scaleY(1);
  }

  50% {
    transform: scaleY(0.4);
  }
}
</style>
