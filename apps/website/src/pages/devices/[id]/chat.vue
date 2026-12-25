<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import PageHeader from '~/components/PageHeader.vue'
import { useToast } from '~/composables/useToast'
import { useWebChat, type WebChatMessage } from '~/composables/useWebChat'
import { parseRouteParamId } from '~/composables/useRouteParamId'
import { getDeviceDetail } from '~/api/device'

const route = useRoute()
const { t } = useI18n({ useScope: 'global' })
const { showToast } = useToast()
const webChat = useWebChat()

const deviceId = computed(() => parseRouteParamId(route.params.id))

const { state: deviceState } = useQuery({
  key: () => ['device-management', 'device', deviceId.value],
  query: () => {
    if (deviceId.value == null) throw new Error(t('device.invalidDevice'))
    return getDeviceDetail(deviceId.value)
  },
})

const status = webChat.status
const messages = webChat.messages
const device = computed(() => deviceState.value.data ?? null)

const draft = shallowRef('')
const sending = shallowRef(false)

const canSend = computed(() => status.value.status === 'ready' && !sending.value)

async function openChat(): Promise<void> {
  const current = device.value
  if (!current) return
  try {
    await webChat.openSession(current.userId)
  } catch {}
}

const stopOpenOnDevice = watch(device, () => openWhenDeviceReady())

function openWhenDeviceReady(): void {
  const current = device.value
  if (!current) return
  stopOpenOnDevice()
  void openChat()
}

openWhenDeviceReady()

function formatMessageTime(created: number): string {
  const at = new Date(created)
  return at.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
}

function messageStateLabel(message: WebChatMessage): string | null {
  if (message.failed) return t('device.chat.sendFailed')
  if (message.sending) return t('device.chat.sending')
  return null
}

async function sendDraft(): Promise<void> {
  const text = draft.value.trim()
  if (!text || !canSend.value) return
  sending.value = true
  try {
    await webChat.sendText(text)
    draft.value = ''
  } catch {
    showToast(t('device.chat.sendFailed'), { type: 'error' })
  } finally {
    sending.value = false
  }
}

const messageList = useTemplateRef<HTMLDivElement>('messageList')

watch(messages, () => {
  void nextTick(() => {
    const list = messageList.value
    if (list) list.scrollTop = list.scrollHeight
  })
})

const bannerLabel = computed(() => {
  if (status.value.status === 'connecting') return t('device.chat.connecting')
  if (status.value.status === 'preparing') return t('device.chat.preparing')
  if (status.value.status === 'error') {
    return status.value.reason === 'no-credentials'
      ? t('device.chat.noCredentials')
      : t('device.chat.error')
  }
  return null
})

const canRetry = computed(() => status.value.status === 'error')
</script>

<template>
  <div class="page flex h-full flex-col">
    <PageHeader :title="device?.nick || t('device.chat.title')" />

    <div
      v-if="bannerLabel"
      class="mx-4 mt-2 flex items-center justify-between rounded-lg bg-surface-field px-3 py-2 text-small"
      data-test="chat-banner"
    >
      <span>{{ bannerLabel }}</span>
      <button
        v-if="canRetry"
        type="button"
        class="ml-3 flex-none text-primary focus-visible:ring-2 focus-visible:ring-primary/40"
        data-test="chat-retry"
        @click="openChat()"
      >
        {{ t('device.chat.retry') }}
      </button>
    </div>

    <div
      ref="messageList"
      class="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
      data-test="chat-message-list"
    >
      <p
        v-if="status.status === 'ready' && messages.length === 0"
        class="pt-8 text-center text-small text-text-secondary"
      >
        {{ t('device.chat.empty') }}
      </p>
      <div
        v-for="message in messages"
        :key="message.comboId"
        class="flex"
        :class="message.mine ? 'justify-end' : 'justify-start'"
        :data-test="message.mine ? 'chat-message-mine' : 'chat-message-theirs'"
      >
        <div
          class="max-w-[75%] rounded-2xl px-3 py-2 text-body"
          :class="
            message.mine ? 'bg-primary text-primary-text' : 'bg-surface-field text-text-primary'
          "
        >
          <p v-if="message.text !== null" class="break-words whitespace-pre-wrap">
            {{ message.text }}
          </p>
          <p v-else class="text-small opacity-80">{{ t('device.chat.unsupported') }}</p>
          <p class="mt-1 text-right text-small opacity-85">
            {{ formatMessageTime(message.created) }}
            <span v-if="messageStateLabel(message)">· {{ messageStateLabel(message) }}</span>
          </p>
        </div>
      </div>
    </div>

    <form
      class="flex items-center space-x-2 border-t border-border bg-surface px-3 py-2 pb-[env(safe-area-inset-bottom,0.5rem)]"
      @submit.prevent="sendDraft"
    >
      <input
        v-model="draft"
        type="text"
        class="input-field min-h-9 flex-1"
        :placeholder="t('device.chat.sendHint')"
        :disabled="status.status !== 'ready'"
        data-test="chat-input"
        aria-label="chat input"
      />
      <button
        type="submit"
        class="h-11 flex-none rounded-button bg-primary px-5 text-header font-medium text-primary-text flex items-center justify-center disabled:opacity-50"
        :disabled="!canSend || draft.trim() === ''"
        data-test="chat-send"
      >
        {{ t('device.chat.send') }}
      </button>
    </form>
  </div>
</template>
