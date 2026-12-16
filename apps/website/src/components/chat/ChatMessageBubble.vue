<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataStatus, WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Avatar from '~/components/Avatar.vue'

const props = withDefaults(
  defineProps<{
    message: WL_IDbMsgData
    paused?: boolean
    playing?: boolean
    progressMs?: number | null
    senderAvatar?: string | null
    senderName?: string
    self?: boolean
  }>(),
  {
    paused: false,
    playing: false,
    progressMs: null,
    senderAvatar: null,
    senderName: '',
    self: false,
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

const progressLabel = computed(() => {
  const progress = props.progressMs
  if (progress === null) return ''
  return `${Math.floor(progress / 1000)}s`
})
</script>

<template>
  <li class="flex" :class="self ? 'flex-row-reverse' : 'flex-row'">
    <Avatar :name="senderName || '?'" :src="senderAvatar" size="sm" />
    <div class="mx-2 flex min-w-0 max-w-[75%] flex-col" :class="self ? 'items-end' : 'items-start'">
      <span v-if="!self && senderName" class="text-small text-text-secondary">{{
        senderName
      }}</span>
      <p v-if="withdrawn" class="text-small text-text-secondary">{{ withdrawnLabel }}</p>
      <div
        v-else-if="isText"
        class="min-w-0 break-words rounded-standard bg-surface-elevated px-3 py-2 text-body"
      >
        {{ message.textData }}
      </div>
      <div
        v-else-if="isAudio"
        class="flex items-center rounded-standard bg-surface-elevated px-2 py-1.5"
      >
        <button
          type="button"
          class="icon-button h-9 w-9 focus-visible:ring-2 focus-visible:ring-primary/40"
          :aria-label="playing && !paused ? t('chat.audioPause') : t('chat.audioPlay')"
          @click="emit('play', message)"
        >
          <span
            :class="playing && !paused ? 'i-ph-pause-fill' : 'i-ph-play-fill'"
            class="text-xl text-text-primary"
            aria-hidden="true"
          />
        </button>
        <span v-if="progressLabel" class="ml-1 flex-none text-small text-text-secondary">
          {{ progressLabel }}
        </span>
      </div>
      <div
        v-else
        class="min-w-0 truncate rounded-standard bg-surface-elevated px-3 py-2 text-body text-text-secondary"
      >
        {{ placeholder }}
      </div>
    </div>
  </li>
</template>
