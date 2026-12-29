import type { WeilaCore, WL_ExtEventID, WL_IDbUserInfo } from '@vois/weila-sdk-core'
import { shallowRef } from 'vue'
import { safeParse } from 'valibot'
import { weilaUpload } from '~/api/client'
import { useCredentialSession } from '~/auth'
import { countryCodeFor } from '~/auth/constants'
import { useAccountRegistry } from '~/composables/useAccountRegistry'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { installAudioWorkletPolyfill } from '@vois/polyfill'
import {
  bindAnswerSchema,
  type BindAnswerPayload,
  type DeviceBindDevice,
} from '~/weila/device-bind'

export type WeilaFailureReason = 'no-credentials' | 'init-failed' | 'login-failed' | 'kicked'

export interface WeilaCredentials {
  account: string
  password: string
  countryCode: string
}

export type WeilaLoginState =
  | { kind: 'idle' }
  | { kind: 'initializing' }
  | { kind: 'login-pending' }
  | { kind: 'ready' }
  | { kind: 'failed'; reason: WeilaFailureReason }

const PROD_WEILA_WEBSOCK = 'wss://api.voischat.cn/voischat/bridge'

const coreRef = shallowRef<WeilaCore | null>(null)

export function getCore(): WeilaCore | null {
  return coreRef.value
}

export const loginState = shallowRef<WeilaLoginState>({ kind: 'idle' })

export const audioReady = shallowRef(true)

export const loginUserInfo = shallowRef<WL_IDbUserInfo | null>(null)

export type DeviceBindAnswerStatus = 'accepted' | 'rejected' | 'ignored'

export interface DeviceBindAnswer {
  status: DeviceBindAnswerStatus
  verifyCode: string
  device: DeviceBindDevice
}

const deviceBindAnswerListeners = new Set<(answer: DeviceBindAnswer) => void>()

export function onDeviceBindAnswer(listener: (answer: DeviceBindAnswer) => void): () => void {
  deviceBindAnswerListeners.add(listener)
  return () => {
    deviceBindAnswerListeners.delete(listener)
  }
}

function debugCredentials(): WeilaCredentials | null {
  const debugAllowed = import.meta.env.DEV || isWebviewDebug()
  if (!debugAllowed) return null
  const account = import.meta.env.VITE_DEBUG_CHAT_ACCOUNT
  const password = import.meta.env.VITE_DEBUG_CHAT_PASSWORD
  if (!account || !password) return null
  return { account, password, countryCode: import.meta.env.VITE_DEBUG_CHAT_COUNTRY_CODE || '0' }
}

function resolveCredentials(explicit?: WeilaCredentials): WeilaCredentials | null {
  if (explicit) return explicit
  const account = useCredentialSession().session.value?.account
  if (account) {
    const saved = useAccountRegistry().savedCredentials.value.find(
      (entry) => entry.account === account,
    )
    if (saved) {
      return {
        account: saved.account,
        password: saved.password,
        countryCode: countryCodeFor(account),
      }
    }
  }
  return debugCredentials()
}

async function ensureCore(attempt: number): Promise<WeilaCore | null> {
  if (coreRef.value) return coreRef.value

  const {
    createWeilaAudioInitController,
    setConfigData,
    setLogLevel,
    WeilaCore,
    WL_AnswerStatus,
    WL_ConfigID,
    WL_ExtEventID,
  } = await import('@vois/weila-sdk-core')

  setLogLevel(import.meta.env.DEV ? 'info' : 'silent')

  const baseUrl = import.meta.env.BASE_URL
  setConfigData([
    { id: WL_ConfigID.WL_RES_DATA_OPUS_WASM_ID, url: `${baseUrl}opuslibs.wasm`, version: 4 },
    {
      id: WL_ConfigID.WL_RES_RING_START_PLAY_ID,
      url: `${baseUrl}assets/start_player.wav`,
      version: 4,
    },
    {
      id: WL_ConfigID.WL_RES_RING_STOP_PLAY_ID,
      url: `${baseUrl}assets/stop_player.wav`,
      version: 4,
    },
    {
      id: WL_ConfigID.WL_RES_RING_START_RECORD_ID,
      url: `${baseUrl}assets/start_record.wav`,
      version: 4,
    },
    {
      id: WL_ConfigID.WL_RES_RING_STOP_RECORD_ID,
      url: `${baseUrl}assets/stop_record.wav`,
      version: 4,
    },
  ])

  installAudioWorkletPolyfill()
  const audioWorkletSupported = 'audioWorklet' in (globalThis.AudioContext?.prototype ?? {})
  audioReady.value = audioWorkletSupported

  const audio = audioWorkletSupported
    ? createWeilaAudioInitController({
        getCore: () => coreRef.value,
        setInitialized: (initialized) => {
          audioReady.value = initialized
        },
        onInitialInitError: (error) => console.warn('[weila] audio init failed', error),
        onDeferredInitError: (error) => console.warn('[weila] deferred audio init failed', error),
      })
    : null

  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  const webSock =
    import.meta.env.VITE_WEB_SOCK ||
    (import.meta.env.DEV ? `${protocol}://${location.host}/voischat/bridge` : PROD_WEILA_WEBSOCK)

  const instance = new WeilaCore()
  await instance.weila_init({
    appId: import.meta.env.VITE_APP_ID,
    appKey: import.meta.env.VITE_APP_KEY,
    webSock,
  })
  if (activeAttempt !== attempt) return null

  instance.weila_setFileUploader(async (file, fileName) => weilaUpload(file, fileName))

  instance.weila_onEvent((eventId: WL_ExtEventID, eventData: BindAnswerPayload) => {
    if (eventId === WL_ExtEventID.WL_EXT_KICKOUT_IND) {
      if (coreRef.value === null ? activeAttempt !== attempt : coreRef.value !== instance) return
      if (activeAttempt !== 0) {
        activeAttempt = 0
        pending = null
      }
      coreRef.value = null
      loginUserInfo.value = null
      loginState.value = { kind: 'failed', reason: 'kicked' }
      return
    }
    if (eventId !== WL_ExtEventID.WL_EXT_DEVICE_BINDING_ANSWER_IND) return
    if (coreRef.value !== instance) return
    const decoded = safeParse(bindAnswerSchema, eventData)
    if (!decoded.success) return
    const answer: DeviceBindAnswer = {
      status:
        decoded.output.status === WL_AnswerStatus.ANSWER_ACCEPT
          ? 'accepted'
          : decoded.output.status === WL_AnswerStatus.ANSWER_REJECT
            ? 'rejected'
            : 'ignored',
      verifyCode: decoded.output.verifyCode,
      device: decoded.output.deviceInfo,
    }
    for (const listener of deviceBindAnswerListeners) listener(answer)
  })

  coreRef.value = instance
  audio?.initializeWithUserGestureRetry()
  return instance
}

let pending: Promise<void> | null = null
let nextAttempt = 0
let activeAttempt = 0

function isBusy(state: WeilaLoginState): boolean {
  return state.kind === 'initializing' || state.kind === 'login-pending'
}

export function startWeilaSession(credentials?: WeilaCredentials): Promise<void> {
  if (pending) return pending
  const current = loginState.value
  if (current.kind === 'ready' || isBusy(current)) return Promise.resolve()

  const attempt = ++nextAttempt
  activeAttempt = attempt
  const task = (async () => {
    const resolved = resolveCredentials(credentials)
    if (!resolved) {
      loginState.value = { kind: 'failed', reason: 'no-credentials' }
      return
    }
    loginState.value = { kind: 'initializing' }
    try {
      const instance = await ensureCore(attempt)
      if (instance === null || activeAttempt !== attempt) return
      loginState.value = { kind: 'login-pending' }
      await instance.weila_login(resolved.account, resolved.password, resolved.countryCode, {
        md5: true,
      })
      if (activeAttempt !== attempt) return
      loginUserInfo.value = instance.getLoginUserInfo()
      loginState.value = { kind: 'ready' }
    } catch (error) {
      if (activeAttempt !== attempt) return
      console.error('[weila] session start failed', error)
      loginState.value = { kind: 'failed', reason: coreRef.value ? 'login-failed' : 'init-failed' }
    }
  })()
  const wrapped = task.finally(() => {
    if (activeAttempt === attempt) {
      activeAttempt = 0
      pending = null
    }
  })
  pending = wrapped
  return pending
}
