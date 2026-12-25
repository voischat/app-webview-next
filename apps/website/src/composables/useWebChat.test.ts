import { describe, expect, it, vi } from 'vite-plus/test'
import {
  createWebChatMachine,
  WebChatFailure,
  type WebChatCore,
  type WebChatBackend,
} from './useWebChat'
import { resolveWebChatCredentials } from './webChatCredentials'
import type {
  WL_ExtEventCallback,
  WL_ExtEventPayload,
  WL_IDbMsgData,
  WL_IDbSession,
  WL_IDbUserInfo,
} from '@vois/weila-sdk-core'

const DATA_PREPARE_IND = 0
const MSG_SEND_IND = 4
const KICKOUT_IND = 27

interface MsgDataOverrides {
  combo_id?: string
  msgId?: number
  created?: number
  senderId?: number
  textData?: string
}

function makeMsgData(fields: MsgDataOverrides = {}): WL_IDbMsgData {
  return {
    combo_id: fields.combo_id ?? 'combo-1',
    senderId: fields.senderId ?? 999,
    sessionId: '1848581',
    sessionType: 1,
    msgId: fields.msgId ?? 11,
    created: fields.created ?? 1_000,
    autoReply: 0,
    status: 1,
    msgType: 0,
    textData: fields.textData ?? 'hello from device',
  }
}

function makeUserInfo(userId: number): WL_IDbUserInfo {
  return {
    userId,
    weilaNum: String(userId),
    sex: 0,
    nick: 'tester',
    pinyinName: 'tester',
    avatar: '',
    created: 0,
    status: 0,
    userType: 0,
  }
}

function makeSession(): WL_IDbSession {
  return {
    combo_id_type: '1848581:1',
    sessionId: '1848581',
    sessionType: 1,
    sessionName: 'device',
    sessionAvatar: '',
    readMsgId: 0,
    lastMsgId: 0,
    latestUpdate: 0,
    status: 0,
  }
}

interface FakeBackend {
  backend: WebChatBackend
  adoptedTokens: string[]
}

interface FakeCoreHarness {
  core: WebChatCore
  emit: (eventId: number, eventData: WL_ExtEventPayload) => void
  pushLiveMessage: (msgData: WL_IDbMsgData) => void
  initCalls: () => number
  loginCalls: () => number
  logoutCalls: () => number
  sendTextCalls: () => string[]
  history: WL_IDbMsgData[]
  sendTextResult: { value: boolean }
  sendTextReject: { value: boolean }
  loginResult: { reject: boolean }
}

function createFakeCore(selfUserId: number): FakeCoreHarness {
  const eventHandlers = new Set<WL_ExtEventCallback>()
  const liveHandlers = new Set<(msgData: WL_IDbMsgData) => void>()
  const calls = { init: 0, login: 0, logout: 0 }
  const sendTextCalls: string[] = []
  const history: WL_IDbMsgData[] = []
  const sendTextResult = { value: true }
  const sendTextReject = { value: false }
  const loginResult = { reject: false }

  const core: WebChatCore = {
    weila_onEvent: (callback) => eventHandlers.add(callback),
    weila_offEvent: (callback) => eventHandlers.delete(callback),
    weila_init: async () => {
      calls.init += 1
      return true
    },
    weila_login: async () => {
      calls.login += 1
      if (loginResult.reject) throw new Error('auth denied')
      return makeUserInfo(selfUserId)
    },
    getLoginUserInfo: () => makeUserInfo(selfUserId),
    weila_get_token: async () => 'sdk-token-1',
    weila_getSession: () => undefined,
    weila_startNewSession: async () => makeSession(),
    weila_getMsgDatas: async () => [...history],
    weila_subscribe: (_topic, callback) => {
      liveHandlers.add(callback)
      return () => liveHandlers.delete(callback)
    },
    weila_sendTextMsg: async (_sessionId, _sessionType, text) => {
      sendTextCalls.push(text)
      if (sendTextReject.value) throw new Error('socket gone')
      return sendTextResult.value
    },
    weila_setSessionMsgRead: async () => true,
    weila_logout: async () => {
      calls.logout += 1
      return true
    },
  }

  return {
    core,
    emit: (eventId, eventData) => {
      for (const handler of eventHandlers) handler(eventId, eventData)
    },
    pushLiveMessage: (msgData) => {
      for (const handler of liveHandlers) handler(msgData)
    },
    initCalls: () => calls.init,
    loginCalls: () => calls.login,
    logoutCalls: () => calls.logout,
    sendTextCalls: () => [...sendTextCalls],
    history,
    sendTextResult,
    sendTextReject,
    loginResult,
  }
}

function createBackend(harness: FakeCoreHarness, account = '10100464'): FakeBackend {
  const adoptedTokens: string[] = []
  const fake: FakeBackend = {
    adoptedTokens,
    backend: {
      createCore: () => harness.core,
      resolveCredentials: () => ({ account, password: 'pw', countryCode: '0' }),
      adoptSessionToken: (token) => adoptedTokens.push(token),
    },
  }
  return fake
}

describe('resolveWebChatCredentials', () => {
  const saved = [
    { account: '10100464', password: 'a', userId: 441 },
    { account: '12679166', password: 'b', userId: 1541034 },
  ]

  it('matches on userId first', () => {
    const resolved = resolveWebChatCredentials(saved, { userId: 1541034, account: '10100464' })
    expect(resolved).toEqual({ account: '12679166', password: 'b', countryCode: '0' })
  })

  it('falls back to account match for userId-less saves', () => {
    const legacy = [{ account: '10300098', password: 'c' }]
    const resolved = resolveWebChatCredentials(legacy, { account: '10300098' })
    expect(resolved).toEqual({ account: '10300098', password: 'c', countryCode: '0' })
  })

  it('rejects an account match when the saved entry carries a different userId', () => {
    const resolved = resolveWebChatCredentials(saved, { userId: 7, account: '10100464' })
    expect(resolved).toBeNull()
  })

  it('returns null without a session', () => {
    expect(resolveWebChatCredentials(saved, null)).toBeNull()
  })

  it('derives the phone country code for mainland mobile numbers', () => {
    const resolved = resolveWebChatCredentials([{ account: '13800138000', password: 'p' }], {
      account: '13800138000',
    })
    expect(resolved?.countryCode).toBe('86')
  })
})

describe('web chat machine status derivation', () => {
  it('moves idle -> connecting -> preparing -> ready and adopts the SDK token', async () => {
    const harness = createFakeCore(441)
    const { backend, adoptedTokens } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const ready = machine.ensureReady()
    expect(machine.status.value.status).toBe('connecting')
    harness.emit(DATA_PREPARE_IND, { state: 0, msg: '' })
    await Promise.resolve()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready

    expect(machine.status.value).toEqual({ status: 'ready' })
    expect(adoptedTokens).toEqual(['sdk-token-1'])
  })

  it('reports prepare-failed when data prepare ends in failure', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 3, msg: 'db locked' })
    await expect(ready).rejects.toMatchObject({ reason: 'prepare-failed' })
    expect(machine.status.value).toEqual({ status: 'error', reason: 'prepare-failed' })
  })

  it('maps a rejected login to login-failed', async () => {
    const harness = createFakeCore(441)
    harness.loginResult.reject = true
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    await expect(machine.ensureReady()).rejects.toBeInstanceOf(WebChatFailure)
    expect(machine.status.value).toEqual({ status: 'error', reason: 'login-failed' })
  })

  it('reports kicked and tears the core down on the kickout event', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready

    harness.emit(KICKOUT_IND, { reason: 1, reasonText: 'elsewhere' })
    expect(machine.status.value).toEqual({ status: 'error', reason: 'kicked' })
    expect(harness.logoutCalls()).toBe(1)
  })
})

describe('ensureReady idempotence', () => {
  it('shares one attempt across concurrent callers', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const first = machine.ensureReady()
    const second = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await Promise.all([first, second])

    expect(harness.initCalls()).toBe(1)
    expect(harness.loginCalls()).toBe(1)
  })

  it('returns immediately on a second call once ready', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready

    await machine.ensureReady()
    expect(harness.loginCalls()).toBe(1)
  })

  it('restarts with a fresh core after a failed attempt', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)

    const first = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 3, msg: 'fail' })
    await expect(first).rejects.toMatchObject({ reason: 'prepare-failed' })

    const second = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await second

    expect(harness.initCalls()).toBe(2)
    expect(harness.loginCalls()).toBe(2)
  })
})

describe('session and message flow', () => {
  it('opens the device session: creates it when absent, loads history sorted, marks read', async () => {
    const harness = createFakeCore(441)
    harness.history.push(
      makeMsgData({ msgId: 21, created: 2_000, senderId: 441, textData: 'mine first' }),
      makeMsgData({ combo_id: 'combo-2', msgId: 12, created: 1_500 }),
    )
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const startSpy = vi.spyOn(harness.core, 'weila_startNewSession')
    const readSpy = vi.spyOn(harness.core, 'weila_setSessionMsgRead')

    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    expect(startSpy).toHaveBeenCalledWith('1848581', 1)
    expect(machine.activeSession.value).toEqual({ sessionId: '1848581', sessionType: 1 })
    expect(machine.messages.value.map((message) => [message.msgId, message.mine])).toEqual([
      [12, false],
      [21, true],
    ])
    expect(readSpy).toHaveBeenCalledWith('1848581', 1, 21)
  })

  it('renders own sends as pending, then replaces them on the send confirm', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    const sending = machine.sendText('ping')
    expect(machine.messages.value).toHaveLength(1)
    expect(machine.messages.value[0]).toMatchObject({ text: 'ping', mine: true, sending: true })

    harness.emit(MSG_SEND_IND, makeMsgData({ senderId: 441, textData: 'ping', msgId: 30 }))
    await sending

    expect(machine.messages.value).toHaveLength(1)
    expect(machine.messages.value[0]).toMatchObject({
      text: 'ping',
      msgId: 30,
      sending: false,
      mine: true,
    })
  })

  it('accepts device messages arriving through the live subscription', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    harness.pushLiveMessage(
      makeMsgData({ combo_id: 'live-1', msgId: 41, created: 3_000, textData: 'device reply' }),
    )
    expect(machine.messages.value.at(-1)).toMatchObject({ text: 'device reply', mine: false })
  })

  it('keeps both bubbles when two identical sends confirm one by one', async () => {
    const harness = createFakeCore(441)
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    const first = machine.sendText('ping')
    const second = machine.sendText('ping')
    expect(machine.messages.value).toHaveLength(2)
    expect(machine.messages.value.every((message) => message.sending)).toBe(true)

    harness.emit(
      MSG_SEND_IND,
      makeMsgData({ combo_id: 'combo-30', msgId: 30, textData: 'ping', created: 5_000 }),
    )
    await first
    harness.emit(
      MSG_SEND_IND,
      makeMsgData({ combo_id: 'combo-31', msgId: 31, textData: 'ping', created: 5_001 }),
    )
    await second

    expect(machine.messages.value.map((message) => message.msgId)).toEqual([30, 31])
    expect(machine.messages.value.every((message) => !message.sending)).toBe(true)
  })

  it('drops the pending bubble when sendTextMsg reports failure', async () => {
    const harness = createFakeCore(441)
    harness.sendTextResult.value = false
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    await expect(machine.sendText('ping')).rejects.toBeInstanceOf(WebChatFailure)
    expect(machine.messages.value).toHaveLength(0)
  })

  it('drops the pending bubble when sendTextMsg throws', async () => {
    const harness = createFakeCore(441)
    harness.sendTextReject.value = true
    const { backend } = createBackend(harness)
    const machine = createWebChatMachine(backend)
    const ready = machine.ensureReady()
    harness.emit(DATA_PREPARE_IND, { state: 2, msg: '' })
    await ready
    await machine.openSession(1848581)

    await expect(machine.sendText('ping')).rejects.toBeInstanceOf(WebChatFailure)
    expect(machine.messages.value).toHaveLength(0)
  })
})
