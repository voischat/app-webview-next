<script setup lang="ts">
import type { WL_IDbMsgData, WL_IDbSession } from '@vois/weila-sdk-core'
import { isGroupSessionType } from '@vois/weila-sdk-core'
import {
  resolveMessageSenderInfos,
  useWeilaActiveSession,
  useWeilaAudioPlayback,
  useWeilaChatSend,
  useWeilaChatSessions,
  useWeilaMessageHistory,
  useWeilaMessageListScroll,
  useWeilaPtt,
} from '@vois/weila-sdk-ui/parts'
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, type LocationQueryValue } from 'vue-router'
import Avatar from '~/components/Avatar.vue'
import ChatComposer from '~/components/chat/ChatComposer.vue'
import ChatMediaPreview from '~/components/chat/ChatMediaPreview.vue'
import ChatMessageBubble from '~/components/chat/ChatMessageBubble.vue'
import type { ChatPreviewMedia, ChatPreviewState } from '~/components/chat/chat-preview'
import PageHeader from '~/components/PageHeader.vue'
import { useToast } from '~/composables/useToast'
import { audioReady, getCore, loginState, loginUserInfo, startWeilaSession } from '~/weila/core'
import { formatChatSeparatorTime, normalizeCreatedMs, SEPARATOR_GAP_MS } from '~/weila/chat-time'
import { toChatDisplayUrl } from '~/weila/chat-urls'
import type { ChatLocation } from '~/weila/chat-location'
import { useWeilaUiLocale } from '~/weila/ui-i18n'

const { t } = useI18n({ useScope: 'global' })
const route = useRoute()
const { showToast } = useToast()
const weila = useWeilaUiLocale()

void startWeilaSession()

function firstQueryValue(value: LocationQueryValue | LocationQueryValue[]): string {
  const first = Array.isArray(value) ? value[0] : value
  return first ?? ''
}

const sessionId = computed(() => firstQueryValue(route.query.sessionId))
const sessionType = computed(() => Number(firstQueryValue(route.query.sessionType)))

const {
  sessions,
  loading: sessionsLoading,
  error: sessionsError,
  invalidSessionKeys,
  refreshSilently,
} = useWeilaChatSessions(getCore)

const selectedSession = computed(() =>
  sessions.value.find(
    (session) => session.sessionId === sessionId.value && session.sessionType === sessionType.value,
  ),
)

function sessionKey(session: WL_IDbSession): string {
  return `${session.sessionId}-${session.sessionType}`
}

const selectedSessionInvalid = computed(
  () => selectedSession.value != null && invalidSessionKeys.has(sessionKey(selectedSession.value)),
)

const sessionThreadKey = computed(() =>
  selectedSession.value ? sessionKey(selectedSession.value) : '',
)

const ready = computed(() => loginState.value.kind === 'ready')
const booting = computed(
  () => loginState.value.kind === 'initializing' || loginState.value.kind === 'login-pending',
)
const failed = computed(() => loginState.value.kind === 'failed')
const unavailableNoCredentials = computed(
  () => loginState.value.kind === 'failed' && loginState.value.reason === 'no-credentials',
)

const playback = useWeilaAudioPlayback({
  getCore,
  onRealtimePttFinished: async () => {
    await history.loadMore(0)
    await refreshSilently()
  },
})

const history = useWeilaMessageHistory(getCore, () => selectedSession.value ?? undefined, {
  shouldAppendMessage: (message) => !playback.isRealtimePttMessage(message),
})

const {
  messages,
  senderInfos: historySenderInfos,
  hasMore,
  loading: historyLoading,
  error: historyError,
  loadMore,
} = history

useWeilaActiveSession({
  getCore,
  getSession: () => selectedSession.value,
  invalid: () => selectedSessionInvalid.value,
})

const send = useWeilaChatSend({
  getCore,
  getSession: () => selectedSession.value ?? null,
  onSent: () => nextTick(() => scroll.scrollToBottom()),
})

const ptt = useWeilaPtt({
  getCore,
  getSession: () => selectedSession.value ?? null,
  beforeStart: () => send.checkSendAllowed(),
  onError: () => showToast(t('chat.pttFailed'), { type: 'error' }),
})

const listContainer = useTemplateRef<HTMLElement>('listContainer')

const scroll = useWeilaMessageListScroll({
  container: listContainer,
  messages: () => messages.value,
  hasMore: () => hasMore.value,
  loading: () => historyLoading.value,
  warning: () => (historyError.value ? weila.t('session.failedToLoad') : undefined),
  onLoadMore: () => void loadMore(),
})

const senderInfos = computed(() =>
  resolveMessageSenderInfos({
    senderInfos: historySenderInfos.value,
    loginUser: loginUserInfo.value,
    session: selectedSession.value,
  }),
)

const draft = shallowRef('')

const preview = shallowRef<ChatPreviewState | null>(null)

const sessionUnavailable = computed(
  () =>
    ready.value &&
    !sessionsLoading.value &&
    sessionsError.value == null &&
    (selectedSession.value == null || selectedSessionInvalid.value),
)

const headerTitle = computed(() => selectedSession.value?.sessionName || t('chat.title'))

const realtimePttLabel = computed(() =>
  playback.realtimePttPlaying.value ? t('chat.realtimePttPlaying') : t('chat.realtimePttFinishing'),
)

const isGroupSession = computed(() => isGroupSessionType(selectedSession.value?.sessionType ?? 0))

const readWatermark = shallowRef<number | null>(null)

watch(
  selectedSession,
  (session) => {
    if (session && readWatermark.value === null) readWatermark.value = session.readMsgId
  },
  { immediate: true },
)

interface ThreadSeparator {
  kind: 'separator'
  key: string
  time: string
}

interface ThreadMessage {
  kind: 'message'
  key: string
  message: WL_IDbMsgData
}

type ThreadItem = ThreadSeparator | ThreadMessage

const threadItems = computed<ThreadItem[]>(() => {
  const items: ThreadItem[] = []
  let previousCreated = 0
  for (const message of messages.value) {
    const created = message.created > 0 ? normalizeCreatedMs(message.created) : 0
    if (previousCreated > 0 && created > 0) {
      if (created - previousCreated > SEPARATOR_GAP_MS) {
        items.push({
          kind: 'separator',
          key: `separator-${message.combo_id}`,
          time: formatChatSeparatorTime(created, t),
        })
      }
    }
    items.push({ kind: 'message', key: message.combo_id, message })
    if (created > 0) previousCreated = created
  }
  return items
})

const messageEntrances = shallowRef<ReadonlySet<string>>(new Set())
let trackedThreadKey = ''
let historyLoaded = false
let loadStarted = false
let seenKeys: string[] = []
let seenMaxMsgId = 0

function rememberMessages(list: readonly WL_IDbMsgData[]): void {
  seenKeys = list.map((message) => message.combo_id)
  for (const message of list) {
    if (message.msgId > seenMaxMsgId) seenMaxMsgId = message.msgId
  }
}

watch(
  [sessionThreadKey, historyLoading, messages, historyError],
  ([threadKey, loading, list, error]) => {
    if (threadKey !== trackedThreadKey) {
      trackedThreadKey = threadKey
      historyLoaded = false
      loadStarted = false
      seenKeys = []
      seenMaxMsgId = 0
      if (messageEntrances.value.size > 0) messageEntrances.value = new Set()
    }
    if (loading) {
      loadStarted = true
      return
    }
    if (!historyLoaded) {
      if (!loadStarted && !error) return
      historyLoaded = true
      rememberMessages(list)
      return
    }
    const previous = new Set(seenKeys)
    let anchorIndex = -1
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (previous.has(list[index].combo_id)) {
        anchorIndex = index
        break
      }
    }
    const arrivals: string[] = []
    for (const [index, message] of list.entries()) {
      if (previous.has(message.combo_id)) continue
      if (anchorIndex >= 0 ? index > anchorIndex : message.msgId > seenMaxMsgId) {
        arrivals.push(message.combo_id)
      }
    }
    rememberMessages(list)
    if (arrivals.length === 0) return
    const next = new Set(messageEntrances.value)
    for (const comboId of arrivals) next.add(comboId)
    messageEntrances.value = next
  },
  { immediate: true },
)

watch(
  loginState,
  (state) => {
    if (state.kind === 'ready') void refreshSilently()
  },
  { immediate: true },
)

function retry(): void {
  void startWeilaSession()
}

function senderOf(message: WL_IDbMsgData) {
  return senderInfos.value.get(message.senderId)
}

function isSelf(message: WL_IDbMsgData): boolean {
  return message.senderId === loginUserInfo.value?.userId
}

function isNewMessage(message: WL_IDbMsgData): boolean {
  return readWatermark.value !== null && message.msgId > readWatermark.value
}

function togglePlay(message: WL_IDbMsgData): void {
  if (playback.pausedAudioId.value === message.combo_id) {
    void playback.play(message)
    return
  }
  if (playback.playingAudioId.value === message.combo_id) {
    playback.pause(message)
    return
  }
  void playback.play(message)
}

function openPreviewMedia(media: ChatPreviewMedia): void {
  preview.value = media
}

function openPreviewLocation(location: ChatLocation): void {
  preview.value = { kind: 'location', location }
}

function closePreview(): void {
  preview.value = null
}

async function submitText(): Promise<void> {
  const text = draft.value
  if (!text) return
  if (!(await send.checkSendAllowed())) {
    showToast(t('chat.sendBlocked'), { type: 'error' })
    return
  }
  draft.value = ''
  const result = await send.sendText(text)
  if (result === 'failed') showToast(t('chat.sendFailed'), { type: 'error' })
}

function onPttStart(): void {
  void ptt.start()
}

function onPttStop(): void {
  if (ptt.status.value !== 'idle') void ptt.stop()
}

function onPickFile(file: File, kind: 'file' | 'image' | 'video'): void {
  if (kind === 'image') void send.sendImage(file)
  else if (kind === 'video') void send.sendVideo(file)
  else void send.sendFile(file)
}
</script>

<template>
  <div class="page h-screen flex flex-col">
    <PageHeader :title="headerTitle">
      <div class="flex min-w-0 flex-1 items-center pr-3">
        <Avatar
          :name="headerTitle"
          :src="toChatDisplayUrl(selectedSession?.sessionAvatar ?? '')"
          size="md"
        />
        <span class="ml-3 min-w-0 truncate text-title-compact font-semibold text-text-primary">
          {{ headerTitle }}
        </span>
      </div>
    </PageHeader>

    <main v-if="failed" class="p-4">
      <div class="py-12 text-center">
        <p class="text-title-compact font-medium">{{ t('chat.unavailableTitle') }}</p>
        <p class="mt-2 text-body text-text-secondary">
          {{
            unavailableNoCredentials
              ? t('chat.unavailableNoCredentials')
              : loginState.reason === 'kicked'
                ? t('chat.sessionEnded')
                : weila.t('session.failedToLoad')
          }}
        </p>
        <button
          type="button"
          class="press mt-6 rounded-small bg-primary px-4 py-2 text-primary-text"
          @click="retry"
        >
          {{ t('translation.retry') }}
        </button>
      </div>
    </main>

    <main v-else-if="booting" class="py-12 text-center text-body text-text-secondary">
      {{ t('translation.loading') }}
    </main>

    <div v-else-if="sessionUnavailable" class="py-12 text-center text-body text-text-secondary">
      {{ t('chat.sessionUnavailable') }}
    </div>

    <template v-else>
      <div class="relative min-h-0 flex-1">
        <div
          ref="listContainer"
          class="h-full min-w-0 overscroll-contain overflow-x-hidden overflow-y-auto px-4 pt-3 pb-24"
          @scroll="scroll.onScroll"
        >
          <ul class="space-y-3">
            <template v-for="item in threadItems" :key="item.key">
              <div
                v-if="item.kind === 'separator'"
                class="py-1 text-center text-small text-text-primary"
              >
                {{ item.time }}
              </div>
              <ChatMessageBubble
                v-else
                :class="{ 'chat-message-enter': messageEntrances.has(item.message.combo_id) }"
                :message="item.message"
                :data-msg-id="item.message.combo_id"
                :self="isSelf(item.message)"
                :show-sender="isGroupSession && !isSelf(item.message)"
                :sender-name="senderOf(item.message)?.nick ?? ''"
                :sender-avatar="toChatDisplayUrl(senderOf(item.message)?.avatar ?? '')"
                :show-new-label="!isSelf(item.message) && isNewMessage(item.message)"
                :playing="playback.playingAudioId.value === item.message.combo_id"
                :paused="playback.pausedAudioId.value === item.message.combo_id"
                :progress-ms="playback.playProgressMs.value"
                @play="togglePlay"
                @preview-media="openPreviewMedia"
                @preview-location="openPreviewLocation"
              />
            </template>
          </ul>
          <div
            v-if="playback.realtimePttMessage.value"
            class="mt-3 flex items-center justify-center rounded-standard bg-surface-muted px-3 py-2 text-small text-text-secondary"
          >
            <span class="i-ph-broadcast mr-2 text-base" aria-hidden="true" />
            {{ realtimePttLabel }}
          </div>
          <div v-if="historyError" class="py-2 text-center text-small text-text-secondary">
            {{ weila.t('session.failedToLoad') }}
          </div>
        </div>
        <button
          v-if="scroll.showScrollButton.value"
          type="button"
          class="icon-button absolute left-4 bottom-3 h-10 w-10 rounded-full bg-surface-elevated text-text-primary shadow-lg focus-visible:ring-2 focus-visible:ring-chat-accent/40 motion-reduce:active:scale-100"
          :aria-label="t('chat.backToBottom')"
          @click="scroll.scrollToBottom()"
        >
          <span class="i-ph-arrow-down text-xl" aria-hidden="true" />
        </button>
      </div>

      <ChatComposer
        v-model="draft"
        :audio-ready="audioReady"
        :ptt-status="ptt.status.value"
        @submit="submitText"
        @ptt-start="onPttStart"
        @ptt-stop="onPttStop"
        @pick-file="onPickFile"
      />
    </template>

    <ChatMediaPreview :state="preview" @close="closePreview" />
  </div>
</template>

<style>
.chat-message-enter {
  animation: chat-message-enter 200ms var(--ease-out);
}

@keyframes chat-message-enter {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes chat-message-enter-fade {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chat-message-enter {
    animation: chat-message-enter-fade 200ms var(--ease-out);
  }
}
</style>
