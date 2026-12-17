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

function formatClock(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function formatElapsed(ms: number, totalMs: number): string {
  if (totalMs >= 60_000) return formatClock(ms)
  const tenths = Math.floor((ms % 1000) / 100)
  return `${formatClock(Math.floor(ms / 1000) * 1000)}.${tenths}`
}

const timeLabel = computed(() => {
  if (props.playing || props.paused) {
    if (props.progressMs === null || durationSeconds.value <= 0) return ''
    const totalMs = durationSeconds.value * 1000
    return `${formatElapsed(props.progressMs, totalMs)} / ${formatClock(totalMs)}`
  }
  return durationSeconds.value > 0 ? `${Math.floor(durationSeconds.value)}"` : ''
})

const animating = computed(() => props.playing && !props.paused)
</script>

<template>
  <button
    type="button"
    class="flex h-9 w-9 flex-none items-center justify-center rounded-full border-2 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-chat-accent/40"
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
        index % 2 ? 'opacity-60' : 'opacity-100',
        animating ? 'chat-audio-bar-playing' : undefined,
      ]"
      :style="{
        height: `${height}px`,
        animationDelay: `-${index * 0.1}s`,
      }"
    />
  </span>
  <span v-if="timeLabel" class="ml-2 flex-none font-medium">
    {{ timeLabel }}
  </span>
</template>

<style>
.chat-audio-bar {
  transform-origin: center;
}

.chat-audio-bar-playing {
  animation: chat-audio-wave 0.8s ease-in-out infinite;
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
