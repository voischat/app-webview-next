<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataStatus, WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'
import ChatMediaBubble from '~/components/chat/ChatMediaBubble.vue'
import ChatVoiceBubble from '~/components/chat/ChatVoiceBubble.vue'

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
const isMedia = computed(
  () =>
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE ||
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE ||
    props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE,
)

const withdrawnLabel = computed(() =>
  weila.t(props.self ? 'message.withdrawnByMe' : 'message.withdrawnByOther'),
)

const placeholder = computed(() => {
  const message = props.message
  switch (message.msgType) {
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE:
      return message.location.name || message.location.title || weila.t('message.viewLocation')
    default:
      return weila.t('message.unsupported')
  }
})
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
        class="min-w-0 max-w-full break-words rounded-3xl px-4 py-2.5 text-body"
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
        <ChatVoiceBubble
          :message="message"
          :self="self"
          :playing="playing"
          :paused="paused"
          :progress-ms="progressMs"
          @play="emit('play', $event)"
        />
      </div>
      <ChatMediaBubble v-else-if="isMedia" :message="message" :self="self" />
      <div
        v-else
        class="min-w-0 max-w-full truncate rounded-3xl px-4 py-2.5 text-body"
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
