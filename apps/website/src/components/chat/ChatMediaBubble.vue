<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import { toChatDisplayUrl } from '~/weila/chat-urls'

const props = withDefaults(
  defineProps<{
    message: WL_IDbMsgData
    self?: boolean
  }>(),
  {
    self: false,
  },
)

const weila = useWeilaUiI18n()

const fileInfo = computed(() => {
  const message = props.message
  switch (message.msgType) {
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE:
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE:
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE:
      return message.fileInfo
    default:
      return null
  }
})

const isImage = computed(
  () => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE,
)
const isVideo = computed(
  () => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE,
)
const isFile = computed(() => props.message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE)

const mediaUrl = computed(() => toChatDisplayUrl(fileInfo.value?.fileUrl ?? ''))
const mediaLabel = computed(() =>
  isImage.value ? weila.t('session.preview.image') : weila.t('session.preview.video'),
)
const fileLabel = computed(() => fileInfo.value?.fileName || weila.t('message.file'))
const fallbackLabel = computed(() =>
  isFile.value ? fileLabel.value : weila.t('message.unsupported'),
)
</script>

<template>
  <div
    v-if="isImage || isVideo"
    class="flex h-50 w-40 max-w-full items-center justify-center overflow-hidden rounded-2xl"
    :class="self ? 'bg-chat-accent' : 'bg-surface-field'"
  >
    <img v-if="isImage && mediaUrl" :src="mediaUrl" alt="" class="h-full w-full object-cover" />
    <video
      v-else-if="isVideo && mediaUrl"
      :src="mediaUrl"
      class="h-full w-full object-contain"
      controls
      playsinline
      preload="metadata"
    />
    <span
      v-else
      class="truncate px-2 text-body"
      :class="self ? 'text-chat-accent-text' : 'text-text-secondary'"
    >
      {{ mediaLabel }}
    </span>
  </div>
  <div
    v-else
    class="min-w-0 max-w-full truncate rounded-3xl px-4 py-2.5 text-body"
    :class="self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-secondary'"
  >
    <a
      v-if="mediaUrl"
      :href="mediaUrl"
      target="_blank"
      rel="noopener noreferrer"
      class="block truncate"
    >
      {{ fileLabel }}
    </a>
    <template v-else>{{ fallbackLabel }}</template>
  </div>
</template>
