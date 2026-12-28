<script setup lang="ts">
import type { WL_IDbSession } from '@vois/weila-sdk-core'
import {
  describeSession,
  useWeilaChatSessions,
  useWeilaSessionCrud,
} from '@vois/weila-sdk-ui/parts'
import { computed, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import BaseModal from '~/components/BaseModal.vue'
import ChatSessionRow from '~/components/chat/ChatSessionRow.vue'
import PageHeader from '~/components/PageHeader.vue'
import QueryState from '~/components/settings/QueryState.vue'
import SwipeActionsRow, { type SwipeAction } from '~/components/SwipeActionsRow.vue'
import { useListReveal } from '~/composables/useListReveal'
import { useToast } from '~/composables/useToast'
import { formatChatListTime } from '~/weila/chat-time'
import { toChatDisplayUrl } from '~/weila/chat-urls'
import { getCore, loginState, startWeilaSession } from '~/weila/core'
import { useWeilaUiLocale } from '~/weila/ui-i18n'

const { t } = useI18n({ useScope: 'global' })
const router = useRouter()
const { showToast } = useToast()
const weila = useWeilaUiLocale()

void startWeilaSession()

const { sessions, loading, error, invalidSessionKeys, refresh } = useWeilaChatSessions(getCore)
const crud = useWeilaSessionCrud({ getCore, refreshSessions: () => refresh() })

const deleteTarget = shallowRef<WL_IDbSession | null>(null)

function sessionKey(session: WL_IDbSession): string {
  return `${session.sessionId}-${session.sessionType}`
}

function unreadCount(session: WL_IDbSession): number {
  const lastMsgId = session.lastMsgData?.msgId ?? session.lastMsgId
  return Math.max(0, lastMsgId - session.readMsgId)
}

interface SessionRow {
  session: WL_IDbSession
  key: string
  name: string
  avatar: string
  preview: string
  time: string
  unread: number
  invalid: boolean
  deleting: boolean
}

const rows = computed<SessionRow[]>(() =>
  sessions.value.map((session) => {
    const described = describeSession({ session, t: weila.t })
    return {
      session,
      key: sessionKey(session),
      name: session.sessionName || session.sessionId,
      avatar: toChatDisplayUrl(session.sessionAvatar ?? ''),
      preview: described.preview,
      time: formatChatListTime(session.latestUpdate || session.lastMsgData?.created || 0, t),
      unread: unreadCount(session),
      invalid: invalidSessionKeys.has(sessionKey(session)),
      deleting: crud.deletingSessionKey.value === sessionKey(session),
    }
  }),
)

const { revealing, revealStyle } = useListReveal(() => rows.value)

const booting = computed(
  () => loginState.value.kind === 'initializing' || loginState.value.kind === 'login-pending',
)
const failed = computed(() => loginState.value.kind === 'failed')
const unavailableNoCredentials = computed(
  () => loginState.value.kind === 'failed' && loginState.value.reason === 'no-credentials',
)

watch(
  loginState,
  (state) => {
    if (state.kind === 'ready') void refresh()
  },
  { immediate: true },
)

const queryStatus = computed(() => {
  if (booting.value || loading.value) return 'pending' as const
  if (error.value) return 'error' as const
  return 'success' as const
})

function retry(): void {
  void startWeilaSession()
}

function openSession(session: WL_IDbSession): void {
  router.push({
    path: '/chat/session',
    query: { sessionId: session.sessionId, sessionType: String(session.sessionType) },
  })
}

function sessionActions(row: SessionRow): SwipeAction[] {
  return [
    {
      icon: 'i-ph-trash-simple',
      label: t('chat.deleteSession'),
      tone: 'danger',
      disabled: row.deleting,
      onSelect: () => requestDelete(row.session),
    },
  ]
}

function requestDelete(session: WL_IDbSession): void {
  deleteTarget.value = session
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value
  if (!target) return
  const deleted = await crud.deleteSession(target)
  deleteTarget.value = null
  if (!deleted) showToast(t('chat.deleteFailed'), { type: 'error' })
}
</script>

<template>
  <div class="page">
    <PageHeader :title="t('chat.messagesTitle')" />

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

    <main v-else class="p-4">
      <QueryState
        :status="queryStatus"
        :error="error"
        :empty="rows.length === 0"
        :empty-text="weila.t('session.empty')"
        @retry="refresh()"
      >
        <ul class="space-y-1" :class="{ 'list-reveal': revealing }">
          <li v-for="(row, index) in rows" :key="row.key" :style="revealStyle(index)">
            <SwipeActionsRow :actions="sessionActions(row)">
              <ChatSessionRow
                :name="row.name"
                :avatar="row.avatar"
                :preview="row.preview"
                :time="row.time"
                :unread="row.unread"
                :invalid="row.invalid"
                @click="openSession(row.session)"
              />
            </SwipeActionsRow>
          </li>
        </ul>
      </QueryState>
    </main>

    <BaseModal
      v-if="deleteTarget"
      :title="t('chat.deleteSessionTitle')"
      :cancel-text="t('modal.cancel')"
      :confirm-text="weila.t('session.deleteSession')"
      tone="danger"
      @cancel="deleteTarget = null"
      @confirm="confirmDelete"
    >
      <p>{{ deleteTarget.sessionName || deleteTarget.sessionId }}</p>
    </BaseModal>
  </div>
</template>
