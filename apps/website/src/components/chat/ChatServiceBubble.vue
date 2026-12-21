<script setup lang="ts">
import type { WL_IDbMsgData } from '@vois/weila-sdk-core'
import { WL_IDbMsgDataType } from '@vois/weila-sdk-core'
import { useWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { computed, shallowRef, watch } from 'vue'
import type { ChatPreviewMedia } from '~/components/chat/chat-preview'
import type { ChatLocation } from '~/weila/chat-location'
import { isValidLocation } from '~/weila/chat-location'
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
  'preview-location': [location: ChatLocation]
}>()

const { t, locale } = useWeilaUiI18n()

const payload = computed(() => {
  const message = props.message
  return message.msgType === WL_IDbMsgDataType.WL_DB_MSG_DATA_SERVICE_TYPE
    ? message.servicePayload
    : undefined
})

const qrcode = computed(() => {
  const current = payload.value
  return current?.type === 'qrcode' ? current : undefined
})

const memberChange = computed(() => {
  const current = payload.value
  return current?.type === 'session-member-change' ? current : undefined
})

const alarmPayload = computed(() => {
  const current = payload.value
  return current?.type === 'alarm-power' ||
    current?.type === 'alarm-geofence' ||
    current?.type === 'alarm-sos'
    ? current
    : undefined
})

const qrcodeDisplayUrl = computed(() => toChatDisplayUrl(qrcode.value?.url ?? ''))
const qrcodeThumbnailUrl = computed(() => getMessageThumbnailUrl(qrcodeDisplayUrl.value, 'image'))
const qrcodeLoadFailed = shallowRef(false)

watch(qrcodeThumbnailUrl, () => {
  qrcodeLoadFailed.value = false
})

function handleQrcodeClick(): void {
  const url = qrcode.value?.url
  if (url && qrcodeDisplayUrl.value) emit('preview-media', { kind: 'image', url })
}

const memberNames = computed(() => {
  const current = memberChange.value
  if (!current) return ''
  const separator = locale.value === 'zh-CN' ? '、' : ', '
  return current.members.map((member) => member.nick || String(member.userId)).join(separator)
})

const memberChangeText = computed(() => {
  const current = memberChange.value
  if (!current) return ''
  return current.action === 'join'
    ? t('message.memberJoined', { names: memberNames.value })
    : t('message.memberExited', { names: memberNames.value })
})

const alarmTitle = computed(() => {
  switch (alarmPayload.value?.type) {
    case 'alarm-power':
      return t('message.alarmPower')
    case 'alarm-geofence':
      return t('message.alarmGeofence')
    case 'alarm-sos':
      return t('message.alarmSos')
    default:
      return ''
  }
})

const alarmUser = computed(() => {
  const current = alarmPayload.value
  if (!current) return ''
  if (current.userNick && current.userNumber) {
    return `${current.userNick} (${current.userNumber})`
  }
  return current.userNick ?? current.userNumber ?? ''
})

function joinDetailParts(parts: Array<string | undefined>): string {
  return parts.filter((part): part is string => !!part).join(' · ')
}

function geofenceTransitionText(transitionType: number): string {
  switch (transitionType) {
    case 1:
      return t('message.geofenceEnter')
    case 2:
      return t('message.geofenceExit')
    case 3:
      return t('message.geofenceStay')
    default:
      return ''
  }
}

const alarmDetail = computed(() => {
  const current = alarmPayload.value
  if (!current) return ''
  if (current.type === 'alarm-power') return current.info ?? ''
  if (current.type === 'alarm-sos') return joinDetailParts([current.info, current.address])
  const transition = current.transitionType
    ? geofenceTransitionText(current.transitionType)
    : undefined
  return joinDetailParts([transition, current.address])
})

const alarmLocation = computed(() => {
  const current = alarmPayload.value
  if (!current || current.type === 'alarm-power') return undefined
  if (current.latitude === undefined || current.longitude === undefined) return undefined
  const coordinates = { latitude: current.latitude, longitude: current.longitude }
  if (!isValidLocation(coordinates)) return undefined
  return { ...coordinates, name: current.address ?? '', address: current.address ?? '' }
})

function handleLocationClick(): void {
  const location = alarmLocation.value
  if (location) emit('preview-location', location)
}

const accentText = computed(() => (props.self ? 'text-chat-accent-text' : 'text-text-primary'))
const mutedText = computed(() =>
  props.self ? 'text-chat-accent-text opacity-80' : 'text-text-secondary',
)
</script>

<template>
  <div
    class="max-w-full break-all rounded-2xl px-3 py-2 text-2nd-body"
    :class="
      self
        ? 'bg-chat-accent text-chat-accent-text'
        : 'bg-surface-field border border-surface-border text-text-primary'
    "
  >
    <div v-if="qrcode" class="flex max-w-full flex-col">
      <img
        v-if="qrcodeThumbnailUrl && !qrcodeLoadFailed"
        :src="qrcodeThumbnailUrl"
        class="max-h-[200px] max-w-full cursor-pointer rounded-lg object-cover"
        :alt="t('message.qrcode')"
        @error="qrcodeLoadFailed = true"
        @click="handleQrcodeClick"
      />
      <button
        v-else
        type="button"
        class="flex h-[120px] w-[160px] max-w-full cursor-pointer flex-col items-center justify-center rounded-lg"
        :class="mutedText"
        :aria-label="t('message.qrcode')"
        @click="handleQrcodeClick"
      >
        <span class="i-ph-image mb-1 text-2xl" aria-hidden="true" />
        <span class="text-small">{{ t('message.imageLoadFailed') }}</span>
      </button>
      <div v-if="qrcode.name" class="mt-1.5 font-medium" :class="accentText">
        {{ qrcode.name }}
      </div>
      <div v-if="qrcode.desc" class="text-small" :class="mutedText">
        {{ qrcode.desc }}
      </div>
    </div>

    <div v-else-if="memberChange">{{ memberChangeText }}</div>

    <div v-else-if="payload?.type === 'group-destroy'">{{ t('message.groupDestroyed') }}</div>

    <div v-else-if="alarmPayload" class="flex max-w-full flex-col">
      <div class="font-medium" :class="accentText">
        {{ alarmTitle }}
      </div>
      <div v-if="alarmUser" class="text-small" :class="mutedText">
        {{ alarmUser }}
      </div>
      <div v-if="alarmDetail" class="text-small" :class="mutedText">
        {{ alarmDetail }}
      </div>
      <button
        v-if="alarmLocation"
        type="button"
        class="mt-1 self-start text-small font-medium underline"
        :class="self ? 'text-chat-accent-text' : 'text-chat-accent'"
        @click="handleLocationClick"
      >
        {{ t('message.viewLocation') }}
      </button>
    </div>

    <div v-else>{{ t('message.unsupported') }}</div>
  </div>
</template>
