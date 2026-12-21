<script setup lang="ts">
import type { ChatPreviewMedia } from '~/components/chat/chat-preview'
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataStatus, WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import ChatLocationBubble from '~/components/chat/ChatLocationBubble.vue'
import ChatMediaBubble from '~/components/chat/ChatMediaBubble.vue'
import ChatServiceBubble from '~/components/chat/ChatServiceBubble.vue'
import ChatVoiceBubble from '~/components/chat/ChatVoiceBubble.vue'
import { parseChatText } from '~/weila/chat-emoji'
import type { ChatLocation } from '~/weila/chat-location'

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

const emit = defineEmits<{
  play: [message: WL_IDbMsgData]
  'preview-media': [media: ChatPreviewMedia]
  'preview-location': [location: ChatLocation]
}>()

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
const isMedia = computed(
  () =>
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE ||
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE ||
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE,
)
const isLocation = computed(
  () => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE,
)
const isService = computed(
  () => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_SERVICE_TYPE,
)

const withdrawnLabel = computed(() =>
  weila.t(props.self ? 'message.withdrawnByMe' : 'message.withdrawnByOther'),
)

const EMOJI_CHAR =
  /[#*0-9]\uFE0F?\u20E3|[\u{1F000}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2934}-\u{2935}\u{3030}\u{303D}\u{3297}\u{3299}]/u
const EMOJI_RUN =
  /^(?:\s|[#*0-9]\uFE0F?\u20E3|[\u{1F000}-\u{1FAFF}\u{1F1E6}-\u{1F1FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{2934}-\u{2935}\u{3030}\u{303D}\u{3297}\u{3299}\u{FE0F}\u{200D}])+$/u

function isEmojiOnlyText(text: string): boolean {
  return text !== '' && EMOJI_CHAR.test(text) && EMOJI_RUN.test(text)
}

const emojiOnly = computed(() => isEmojiOnlyText(props.message.textData ?? ''))

const textSegments = computed(() => parseChatText(props.message.textData ?? ''))

const textBubbleSize = computed(() => (emojiOnly.value ? 'text-[2rem] leading-8' : 'text-body'))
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
        class="min-w-0 max-w-full break-words rounded-3xl px-4 py-2.5"
        :class="[
          textBubbleSize,
          self
            ? 'bg-chat-accent text-chat-accent-text'
            : 'bg-surface-field border border-surface-border text-text-primary',
        ]"
      >
        <template v-for="(segment, index) in textSegments" :key="index">
          <img
            v-if="segment.kind === 'emoji'"
            :src="segment.src"
            :alt="segment.code"
            class="inline h-6 w-6 align-middle"
          />
          <template v-else>{{ segment.text }}</template>
        </template>
      </div>
      <div
        v-else-if="isAudio"
        class="flex items-center rounded-3xl px-3 py-2"
        :class="
          self
            ? 'bg-chat-accent text-chat-accent-text'
            : 'bg-surface-field border border-surface-border text-text-primary'
        "
      >
        <ChatVoiceBubble
          :message="message"
          :self="self"
          :playing="playing"
          :paused="paused"
          :progress-ms="progressMs"
          @play="emit('play', $event)"
        />
      </div>
      <ChatMediaBubble
        v-else-if="isMedia"
        :message="message"
        :self="self"
        @preview-media="emit('preview-media', $event)"
      />
      <ChatLocationBubble
        v-else-if="isLocation"
        :message="message"
        :self="self"
        @preview-location="emit('preview-location', $event)"
      />
      <ChatServiceBubble
        v-else-if="isService"
        :message="message"
        :self="self"
        @preview-media="emit('preview-media', $event)"
        @preview-location="emit('preview-location', $event)"
      />
      <div
        v-else
        class="min-w-0 max-w-full truncate rounded-3xl px-4 py-2.5 text-body"
        :class="
          self
            ? 'bg-chat-accent text-chat-accent-text'
            : 'bg-surface-field border border-surface-border text-text-secondary'
        "
      >
        {{ weila.t('message.unsupported') }}
      </div>
      <span v-if="showNewLabel && !self && !withdrawn" class="mt-0.5 text-small text-chat-accent">
        {{ t('chat.newMessage') }}
      </span>
    </div>
  </li>
</template>
