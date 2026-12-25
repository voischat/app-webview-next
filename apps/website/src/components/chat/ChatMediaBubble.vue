<script setup lang="ts">
import type { ChatPreviewMedia } from '~/components/chat/chat-preview'
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed, shallowRef, watch } from 'vue'
import { toChatDisplayUrl } from '~/weila/chat-urls'
import { getMessageThumbnailUrl } from '~/weila/thumbnail'

const props = withDefaults(
  defineProps<{
    message: WL_IDbMsgData
    self?: boolean
  }>(),
  {
    self: false,
  },
)

const emit = defineEmits<{
  'preview-media': [media: ChatPreviewMedia]
}>()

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

const rawUrl = computed(() => fileInfo.value?.fileUrl ?? '')
const displayUrl = computed(() => toChatDisplayUrl(rawUrl.value))
const thumbnailUrl = computed(() => {
  if (!isImage.value && !isVideo.value) return ''
  return getMessageThumbnailUrl(displayUrl.value, isVideo.value ? 'video' : 'image')
})
const loadFailed = shallowRef(false)

watch(thumbnailUrl, () => {
  loadFailed.value = false
})

const mediaLabel = computed(() =>
  isImage.value ? weila.t('session.preview.image') : weila.t('session.preview.video'),
)
const imageFailedLabel = computed(() => weila.t('message.imageLoadFailed'))
const fileLabel = computed(() => fileInfo.value?.fileName || weila.t('message.file'))
const fallbackLabel = computed(() =>
  isFile.value ? fileLabel.value : weila.t('message.unsupported'),
)

function handlePreview(): void {
  if (!displayUrl.value) return
  emit('preview-media', {
    kind: isVideo.value ? 'video' : 'image',
    url: rawUrl.value,
    poster: isVideo.value ? thumbnailUrl.value : undefined,
  })
}
</script>

<template>
  <button
    v-if="isImage || isVideo"
    type="button"
    class="relative flex h-50 w-40 max-w-full items-center justify-center overflow-hidden rounded-2xl transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none"
    :class="self ? 'bg-chat-accent' : 'bg-surface-field'"
    :aria-label="mediaLabel"
    @click="handlePreview"
  >
    <img
      v-if="thumbnailUrl && !loadFailed"
      :src="thumbnailUrl"
      alt=""
      class="h-full w-full object-cover"
      @error="loadFailed = true"
    />
    <span
      v-else-if="isImage"
      class="flex flex-col items-center justify-center px-2 text-center text-small"
      :class="self ? 'text-chat-accent-text' : 'text-text-secondary'"
    >
      <span v-if="thumbnailUrl" class="i-ph-image mb-1 text-2xl" aria-hidden="true" />
      <span>{{ thumbnailUrl ? imageFailedLabel : mediaLabel }}</span>
    </span>
    <span
      v-else
      class="flex flex-col items-center justify-center px-2 text-center text-small"
      :class="self ? 'text-chat-accent-text' : 'text-text-secondary'"
    >
      <span
        class="i-ph-video text-2xl"
        :class="thumbnailUrl ? undefined : 'mb-1'"
        aria-hidden="true"
      />
      <span v-if="!thumbnailUrl">{{ mediaLabel }}</span>
    </span>
    <span
      v-if="isVideo && thumbnailUrl"
      class="absolute inset-0 flex items-center justify-center"
      aria-hidden="true"
    >
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-black/40">
        <span class="i-ph-play ml-1 text-2xl text-white" />
      </span>
    </span>
    <span
      v-if="isVideo && fileInfo?.fileName"
      class="chat-media-caption absolute bottom-0 left-0 right-0 truncate px-2 py-1 text-small text-white"
    >
      {{ fileInfo.fileName }}
    </span>
  </button>
  <div
    v-else
    class="min-w-0 max-w-full truncate rounded-3xl px-4 py-2.5 text-body"
    :class="self ? 'bg-chat-accent text-chat-accent-text' : 'bg-surface-field text-text-secondary'"
  >
    <a
      v-if="displayUrl"
      :href="displayUrl"
      target="_blank"
      rel="noopener noreferrer"
      class="block truncate"
    >
      {{ fileLabel }}
    </a>
    <template v-else>{{ fallbackLabel }}</template>
  </div>
</template>

<style>
.chat-media-caption {
  background-image: linear-gradient(to top, rgba(0, 0, 0, 0.6), transparent);
}
</style>
