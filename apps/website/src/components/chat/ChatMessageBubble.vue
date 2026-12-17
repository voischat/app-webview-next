<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import {
  calculateAudioDuration,
  WL_IDbMsgDataStatus,
  WL_IDbMsgDataType,
} from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'

const BAR_HEIGHTS_PX = [6, 14, 8, 18, 10, 6, 16, 8, 20, 12, 6, 14, 8, 18, 10, 7]

const props = withDefaults(
  defineProps<{
    message: WL_IDbMsgData
    paused?: boolean
    playing?: boolean
    progressMs?: number | null
    senderAvatar?: string | null
    senderName?: string
    self?: boolean
    showNewLabel?: boolean
    showSender?: boolean
  }>(),
  {
    paused: false,
    playing: false,
    progressMs: null,
    senderAvatar: null,
    senderName: '',
    self: false,
    showNewLabel: false,
    showSender: false,
  },
)

const emit = defineEmits<{ play: [message: WL_IDbMsgData] }>()

const weila = useWeilaUiI18n()
const { t } = useI18n({ useScope: 'global' })

const withdrawn = computed(
  () => props.message.status === WL_IDbMsgDataStatus.WL_DB_MSG_DATA_STATUS_WITHDRAW,
)
const isText = computed(() => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_TEXT_TYPE)
const isAudio = computed(
  () =>
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_AUDIO_TYPE ||
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_PTT_TYPE,
)

const withdrawnLabel = computed(() =>
  weila.t(props.self ? 'message.withdrawnByMe' : 'message.withdrawnByOther'),
)

const placeholder = computed(() => {
  const message = props.message
  switch (message.msgType) {
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE:
      return weila.t('session.preview.image')
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE:
      return weila.t('session.preview.video')
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE:
      return message.fileInfo.fileName || weila.t('message.file')
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE:
      return message.location.name || message.location.title || weila.t('message.viewLocation')
    default:
      return weila.t('message.unsupported')
  }
})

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
  <li class="flex items-start" :class="self ? 'justify-end' : 'justify-start'">
    <Avatar
      v-if="showSender && !self"
      class="mr-2 mt-1"
      :name="senderName || '?'"
      :src="senderAvatar"
      size="sm"
    />
    <div class="flex min-w-0 max-w-[70%] flex-col" :class="self ? 'items-end' : 'items-start'">
      <span v-if="showSender && !self && senderName" class="mb-0.5 text-small text-text-primary">
        {{ senderName }}
      </span>
      <p v-if="withdrawn" class="text-small text-text-secondary">{{ withdrawnLabel }}</p>
      <div
        v-else-if="isText"
        class="min-w-0 break-words rounded-3xl px-4 py-2.5 text-body"
        :class="
          self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-primary'
        "
      >
        {{ message.textData }}
      </div>
      <div
        v-else-if="isAudio"
        class="flex items-center rounded-3xl px-3 py-2"
        :class="
          self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-primary'
        "
      >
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
      </div>
      <div
        v-else
        class="min-w-0 truncate rounded-3xl px-4 py-2.5 text-body"
        :class="
          self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-secondary'
        "
      >
        {{ placeholder }}
      </div>
      <span v-if="showNewLabel && !self && !withdrawn" class="mt-0.5 text-small text-chat-accent">
        {{ t('chat.newMessage') }}
      </span>
    </div>
  </li>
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
