<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed } from 'vue'
import type { ChatLocation } from '~/weila/chat-location'
import { isValidLocation } from '~/weila/chat-location'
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

const emit = defineEmits<{
  'preview-location': [location: ChatLocation]
}>()

const weila = useWeilaUiI18n()

const location = computed(() => {
  const message = props.message
  return message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE
    ? message.location
    : null
})

const mapSrc = computed(() => toChatDisplayUrl(location.value?.mapUrl ?? ''))
const displayName = computed(() => location.value?.name || location.value?.title || '')
const address = computed(() => location.value?.address ?? '')
const hasDetails = computed(() => displayName.value !== '' || address.value !== '')

function handlePreview(): void {
  const current = location.value
  if (!current) return
  const target: ChatLocation = {
    latitude: current.latitude,
    longitude: current.longitude,
    name: displayName.value,
    address: address.value,
  }
  if (current.mapUrl) target.mapUrl = current.mapUrl
  if (!isValidLocation(target)) return
  emit('preview-location', target)
}
</script>

<template>
  <button
    type="button"
    class="block max-w-[240px] select-none cursor-pointer overflow-hidden rounded-2xl text-left transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none [-webkit-touch-callout:none]"
    :class="self ? 'bg-chat-accent' : 'bg-surface-field'"
    @click="handlePreview"
  >
    <img v-if="mapSrc" :src="mapSrc" alt="" class="h-30 w-full max-w-full object-cover" />
    <span v-if="hasDetails || !mapSrc" class="block px-3 py-2">
      <span
        v-if="displayName"
        class="block truncate text-2nd-body font-medium"
        :class="self ? 'text-chat-accent-text' : 'text-text-primary'"
      >
        {{ displayName }}
      </span>
      <span
        v-if="address"
        class="block truncate text-small"
        :class="self ? 'text-chat-accent-text' : 'text-text-secondary'"
      >
        {{ address }}
      </span>
      <span
        v-if="!hasDetails"
        class="block truncate text-2nd-body"
        :class="self ? 'text-chat-accent-text' : 'text-text-primary'"
      >
        {{ weila.t('message.viewLocation') }}
      </span>
    </span>
  </button>
</template>
