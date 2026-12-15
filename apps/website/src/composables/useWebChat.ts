import { createGlobalState } from '@vueuse/core'
import { shallowRef, type ShallowRef } from 'vue'
import { useCredentialSession } from '~/auth'
import { ACCOUNT_COUNTRY_CODE, PHONE_COUNTRY_CODE } from '~/auth/constants'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import {
  createWeilaCore,
  WL_DataPrepareState,
  WL_ExtEventID,
  WL_IDbMsgDataStatus,
  WL_IDbSessionType,
  type WL_ExtEventCallback,
  type WL_ExtEventPayload,
  type WL_IDbMsgData,
  type WL_IDbSession,
  type WL_IDbUserInfo,
} from '@vois/weila-sdk-core'

export type WebChatStatus =
  | { status: 'idle' }
  | { status: 'connecting' }
  | { status: 'preparing' }
  | { status: 'ready' }
  | { status: 'error'; reason: WebChatFailureReason }

export type WebChatFailureReason =
  | 'no-credentials'
  | 'init-failed'
  | 'login-failed'
  | 'prepare-failed'
  | 'kicked'
  | 'timeout'
  | 'unexpected'

export interface WebChatMessage {
  comboId: string
  msgId: number
  senderId: number
  mine: boolean
  text: string | null
  created: number
  sending: boolean
  failed: boolean
}

export interface WebChatSessionTarget {
  sessionId: string
  sessionType: number
}

interface WebChatCredentials {
  account: string
  password: string
  countryCode: string
}

export interface WebChatCore {
  weila_onEvent: (callback: WL_ExtEventCallback) => void
  weila_offEvent: (callback: WL_ExtEventCallback) => void
  weila_init: (options: { appId: string; appKey: string; webSock: string }) => Promise<boolean>
  weila_login: (
    account: string,
    password: string,
    countryCode: string,
    options: { md5: boolean },
  ) => Promise<WL_IDbUserInfo>
  getLoginUserInfo: () => WL_IDbUserInfo
  weila_get_token: () => Promise<string>
  weila_getSession: (sessionId: string, sessionType: number) => WL_IDbSession | undefined
  weila_startNewSession: (sessionId: string, sessionType: number) => Promise<WL_IDbSession>
  weila_getMsgDatas: (
    sessionId: string,
    sessionType: number,
    fromMsgId: number,
    count: number,
  ) => Promise<WL_IDbMsgData[]>
  weila_subscribe: (
    topic: 'messages',
    callback: (msgData: WL_IDbMsgData) => void,
    options: { filter: { sessionId: string; sessionType: number }; immediately: boolean },
  ) => () => void
  weila_sendTextMsg: (sessionId: string, sessionType: number, text: string) => Promise<boolean>
  weila_setSessionMsgRead: (
    sessionId: string,
    sessionType: number,
    msgId: number,
  ) => Promise<boolean>
  weila_logout: () => Promise<boolean>
}

export interface WebChatBackend {
  createCore: () => WebChatCore
  resolveCredentials: () => WebChatCredentials | null
  adoptSessionToken: (token: string) => void
}

const WEB_CHAT_APP_ID = import.meta.env.VITE_APP_ID
const WEB_CHAT_APP_KEY = import.meta.env.VITE_APP_KEY
const WEB_CHAT_WSS = 'wss://api.voischat.cn/voischat/bridge'
const WEB_CHAT_HISTORY_COUNT = 50
const WEB_CHAT_READY_TIMEOUT_MS = 30_000

export function resolveWebChatCredentials(
  savedCredentials: ReadonlyArray<{ account: string; password: string; userId?: number }>,
  session: { account?: string; userId?: number } | null,
): { account: string; password: string; countryCode: string } | null {
  if (!session) return null
  const saved = savedCredentials.find(
    (item) =>
      (session.userId !== undefined && item.userId === session.userId) ||
      (item.userId === undefined && item.account === session.account),
  )
  if (!saved) return null
  return {
    account: saved.account,
    password: saved.password,
    countryCode: /^1[3-9]\d{9}$/.test(saved.account) ? PHONE_COUNTRY_CODE : ACCOUNT_COUNTRY_CODE,
  }
}

function toWebChatMessage(data: WL_IDbMsgData, selfUserId: number): WebChatMessage {
  // SAFETY: WL_IDbMsgData is a discriminated union on msgType; text messages
  // carry textData, every other variant renders as an unsupported bubble.
  const text = 'textData' in data ? data.textData : null
  return {
    comboId: data.combo_id,
    msgId: data.msgId,
    senderId: data.senderId,
    mine: data.senderId === selfUserId,
    text,
    created: data.created * 1_000,
    sending: data.status === WL_IDbMsgDataStatus.WL_DB_MSG_DATA_STATUS_SENDING,
    failed:
      data.status === WL_IDbMsgDataStatus.WL_DB_MSG_DATA_STATUS_UNSENT ||
      data.status === WL_IDbMsgDataStatus.WL_DB_MSG_DATA_STATUS_ERR,
  }
}

function compareMessages(left: WebChatMessage, right: WebChatMessage): number {
  return left.created - right.created || left.msgId - right.msgId
}

export class WebChatFailure extends Error {
  readonly reason: WebChatFailureReason

  constructor(reason: WebChatFailureReason, message?: string) {
    super(message ?? reason)
    this.name = 'WebChatFailure'
    this.reason = reason
  }
}

export interface WebChatMachine {
  status: ShallowRef<WebChatStatus>
  messages: ShallowRef<WebChatMessage[]>
  activeSession: ShallowRef<WebChatSessionTarget | null>
  ensureReady: () => Promise<void>
  openSession: (userId: number) => Promise<void>
  sendText: (text: string) => Promise<void>
  logout: () => Promise<void>
}

export function createWebChatMachine(backend: WebChatBackend): WebChatMachine {
  const status = shallowRef<WebChatStatus>({ status: 'idle' })
  const messages = shallowRef<WebChatMessage[]>([])
  const activeSession = shallowRef<WebChatSessionTarget | null>(null)

  let core: WebChatCore | null = null
  let detachEvents: (() => void) | null = null
  let loggedInAccount: string | null = null
  let selfUserId = 0
  let unsubscribeMessages: (() => void) | null = null
  let readyPromise: Promise<void> | null = null
  let resolvePrepare: (() => void) | null = null
  let rejectPrepare: ((error: WebChatFailure) => void) | null = null
  let nextPendingId = 1

  function abandonCore(): void {
    const stale = core
    core = null
    detachEvents?.()
    detachEvents = null
    resolvePrepare = null
    rejectPrepare = null
    unsubscribeMessages?.()
    unsubscribeMessages = null
    activeSession.value = null
    messages.value = []
    if (stale) void stale.weila_logout().catch(() => {})
  }

  function upsertMessage(data: WL_IDbMsgData): void {
    const target = activeSession.value
    if (!target || data.sessionId !== target.sessionId) return
    const incoming = toWebChatMessage(data, selfUserId)
    const remaining: WebChatMessage[] = []
    let replaced = false
    for (const existing of messages.value) {
      if (existing.comboId === incoming.comboId) {
        remaining.push(incoming)
        replaced = true
      } else if (existing.comboId.startsWith('pending-') && existing.text === incoming.text) {
        continue
      } else {
        remaining.push(existing)
      }
    }
    if (!replaced) remaining.push(incoming)
    messages.value = remaining.sort(compareMessages)
  }

  async function runAttempt(): Promise<void> {
    const credentials = backend.resolveCredentials()
    if (!credentials) {
      status.value = { status: 'error', reason: 'no-credentials' }
      throw new WebChatFailure('no-credentials')
    }

    status.value = { status: 'connecting' }
    try {
      const owned = backend.createCore()
      core = owned
      const onSdkEvent: WL_ExtEventCallback = (eventId, eventData) => {
        if (core !== owned) return
        handleOwnedEvent(eventId, eventData)
      }
      owned.weila_onEvent(onSdkEvent)
      detachEvents = () => {
        core = null
        owned.weila_offEvent(onSdkEvent)
      }

      const prepareEnded = new Promise<void>((resolve, reject) => {
        resolvePrepare = () => {
          resolvePrepare = null
          rejectPrepare = null
          resolve()
        }
        rejectPrepare = (error) => {
          resolvePrepare = null
          rejectPrepare = null
          reject(error)
        }
      })

      const inited = await owned.weila_init({
        appId: WEB_CHAT_APP_ID,
        appKey: WEB_CHAT_APP_KEY,
        webSock: WEB_CHAT_WSS,
      })
      if (!inited) throw new WebChatFailure('init-failed')

      try {
        await owned.weila_login(
          credentials.account,
          credentials.password,
          credentials.countryCode,
          { md5: true },
        )
      } catch {
        throw new WebChatFailure('login-failed')
      }
      loggedInAccount = credentials.account
      status.value = { status: 'preparing' }

      const timeoutTimer = setTimeout(
        () => rejectPrepare?.(new WebChatFailure('timeout')),
        WEB_CHAT_READY_TIMEOUT_MS,
      )
      try {
        await prepareEnded
      } finally {
        clearTimeout(timeoutTimer)
      }

      // SAFETY: the SDK login is clientType 129 and kicks the debug-minted
      // clientType 129 session, so HTTP must adopt this newest token to keep
      // making signed /v2 calls; the token value is never logged.
      backend.adoptSessionToken(await owned.weila_get_token())
      selfUserId = owned.getLoginUserInfo().userId
      status.value = { status: 'ready' }
    } catch (error) {
      abandonCore()
      loggedInAccount = null
      status.value = {
        status: 'error',
        reason: error instanceof WebChatFailure ? error.reason : 'unexpected',
      }
      throw error
    }
  }

  function handleOwnedEvent(eventId: WL_ExtEventID, eventData: WL_ExtEventPayload): void {
    if (eventId === WL_ExtEventID.WL_EXT_DATA_PREPARE_IND) {
      // SAFETY: WL_EXT_DATA_PREPARE_IND payloads are WL_DataPrepareInd in the
      // SDK's WL_ExtEventPayload union.
      const prepareInd = eventData as { state: number; msg: string }
      if (prepareInd.state === WL_DataPrepareState.PREPARE_SUCC_END) resolvePrepare?.()
      if (prepareInd.state === WL_DataPrepareState.PREPARE_FAIL_END) {
        rejectPrepare?.(new WebChatFailure('prepare-failed', prepareInd.msg))
      }
      return
    }
    if (eventId === WL_ExtEventID.WL_EXT_MSG_SEND_IND && eventData) {
      // SAFETY: WL_EXT_MSG_SEND_IND payloads are WL_IDbMsgData per the SDK's
      // WL_ExtEventPayload union.
      upsertMessage(eventData as WL_IDbMsgData)
      return
    }
    if (eventId === WL_ExtEventID.WL_EXT_KICKOUT_IND) {
      status.value = { status: 'error', reason: 'kicked' }
      abandonCore()
    }
  }

  async function ensureReady(): Promise<void> {
    if (status.value.status === 'ready') {
      const credentials = backend.resolveCredentials()
      if (credentials && credentials.account === loggedInAccount) return
    }
    if (readyPromise) return readyPromise
    readyPromise = (core ? restart() : runAttempt()).finally(() => {
      readyPromise = null
    })
    return readyPromise
  }

  async function restart(): Promise<void> {
    abandonCore()
    loggedInAccount = null
    status.value = { status: 'idle' }
    await runAttempt()
  }

  async function openSession(userId: number): Promise<void> {
    await ensureReady()
    if (!core) throw new WebChatFailure('unexpected')
    const target: WebChatSessionTarget = {
      sessionId: String(userId),
      sessionType: WL_IDbSessionType.SESSION_INDIVIDUAL_TYPE,
    }

    if (core.weila_getSession(target.sessionId, target.sessionType) === undefined) {
      await core.weila_startNewSession(target.sessionId, target.sessionType)
    }

    const history = await core.weila_getMsgDatas(
      target.sessionId,
      target.sessionType,
      0,
      WEB_CHAT_HISTORY_COUNT,
    )
    unsubscribeMessages?.()
    unsubscribeMessages = core.weila_subscribe('messages', (msgData) => upsertMessage(msgData), {
      filter: { sessionId: target.sessionId, sessionType: target.sessionType },
      immediately: true,
    })
    activeSession.value = target
    messages.value = history.map((data) => toWebChatMessage(data, selfUserId)).sort(compareMessages)

    const latestMsgId = messages.value.reduce((max, message) => Math.max(max, message.msgId), 0)
    if (latestMsgId > 0) {
      await core.weila_setSessionMsgRead(target.sessionId, target.sessionType, latestMsgId)
    }
  }

  async function sendText(text: string): Promise<void> {
    const target = activeSession.value
    if (!core || !target || status.value.status !== 'ready') throw new WebChatFailure('unexpected')
    const pending: WebChatMessage = {
      comboId: `pending-${nextPendingId++}`,
      msgId: 0,
      senderId: selfUserId,
      mine: true,
      text,
      created: Date.now(),
      sending: true,
      failed: false,
    }
    messages.value = [...messages.value, pending]
    const sent = await core.weila_sendTextMsg(target.sessionId, target.sessionType, text)
    if (!sent) {
      messages.value = messages.value.filter((message) => message.comboId !== pending.comboId)
      throw new WebChatFailure('unexpected', 'sendTextMsg returned false')
    }
  }

  async function logout(): Promise<void> {
    abandonCore()
    loggedInAccount = null
    status.value = { status: 'idle' }
  }

  return { status, messages, activeSession, ensureReady, openSession, sendText, logout }
}

export const useWebChat = createGlobalState(() => {
  const { savedCredentials } = useAccountRegistry()
  const { session } = useCredentialSession()
  return createWebChatMachine({
    createCore: () => createWeilaCore(),
    resolveCredentials: () => resolveWebChatCredentials(savedCredentials.value, session.value),
    adoptSessionToken: (token) => {
      if (session.value) session.value = { ...session.value, token }
    },
  })
})
