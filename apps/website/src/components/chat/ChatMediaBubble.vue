<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'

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

const placeholder = computed(() => {
  const message = props.message
  switch (message.msgType) {
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE:
      return weila.t('session.preview.image')
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE:
      return weila.t('session.preview.video')
    case WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE:
      return message.fileInfo.fileName || weila.t('message.file')
    default:
      return weila.t('message.unsupported')
  }
})
</script>

<template>
  <div
    class="min-w-0 truncate rounded-3xl px-4 py-2.5 text-body"
    :class="self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-secondary'"
  >
    {{ placeholder }}
  </div>
</template>
