class AudioContextStub {
  audioWorklet = true
}
Object.assign(AudioContextStub.prototype, { audioWorklet: true })
Reflect.set(globalThis, 'AudioContext', AudioContextStub)

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import type {
  WL_AudioInitControllerOptions,
  WL_FileUploader,
  WL_InitOptions,
} from '@vois/weila-sdk-core'
import { CREDENTIAL_SESSION_KEY, SAVED_LOGIN_CREDENTIALS_KEY } from '~/auth/constants'

interface FakeAudioHandlers {
  setInitialized?: (initialized: boolean) => void
  onInitialInitError?: (error: Error) => void
  onDeferredInitError?: (error: Error) => void
}

interface FakeBindAnswerEvent {
  status: number
  verifyCode: string
  deviceInfo: { userId: number; extensionType: number }
  userInfo: { userId: number }
}

type FakeEventCallback = (eventId: number, eventData?: FakeBindAnswerEvent | null) => void

const fakes = vi.hoisted(() => {
  let loginCalls = 0
  let initCalls = 0
  let initOptions: WL_InitOptions[] = []
  let loginArgs: [account: string, password: string, countryCode: string][] = []
  let uploader: WL_FileUploader | null = null
  let failLogin = false
  let failInit = false
  let audioHandlers: FakeAudioHandlers = {}
  let eventCallback: FakeEventCallback | null = null
  let loginGate: Promise<{ userId: number; nick: string }> | null = null
  let initGate: Promise<boolean> | null = null
  const loginResult = { userId: 10100464, nick: 'test-user' }
  return {
    get loginCalls() {
      return loginCalls
    },
    get initCalls() {
      return initCalls
    },
    get initOptions() {
      return initOptions
    },
    get loginArgs() {
      return loginArgs
    },
    get uploader() {
      return uploader
    },
    get audioHandlers() {
      return audioHandlers
    },
    get eventCallback() {
      return eventCallback
    },
    get loginResult() {
      return loginResult
    },
    coreInit(options: WL_InitOptions): boolean | Promise<boolean> {
      initCalls += 1
      initOptions.push(options)
      if (failInit) throw new Error('init failed')
      if (initGate) {
        const gate = initGate
        initGate = null
        return gate
      }
      return true
    },
    setUploader(next: WL_FileUploader): void {
      uploader = next
    },
    async coreLogin(
      account: string,
      password: string,
      countryCode: string,
    ): Promise<{ userId: number; nick: string }> {
      loginCalls += 1
      loginArgs.push([account, password, countryCode])
      if (loginGate) {
        const gate = loginGate
        loginGate = null
        return gate
      }
      if (failLogin) throw new Error('login failed')
      return loginResult
    },
    deferLogin() {
      let resolve!: (value: { userId: number; nick: string }) => void
      let reject!: (error: Error) => void
      loginGate = new Promise((res, rej) => {
        resolve = res
        reject = rej
      })
      return { resolve: () => resolve(loginResult), reject }
    },
    deferInit() {
      let resolve!: (value: boolean) => void
      initGate = new Promise((res) => {
        resolve = res
      })
      return { resolve: () => resolve(true) }
    },
    captureAudioHandlers(handlers: FakeAudioHandlers): void {
      audioHandlers = handlers
    },
    captureEventCallback(callback: FakeEventCallback): void {
      eventCallback = callback
    },
    setFailLogin(value: boolean): void {
      failLogin = value
    },
    setFailInit(value: boolean): void {
      failInit = value
    },
    reset(): void {
      loginCalls = 0
      initCalls = 0
      initOptions = []
      loginArgs = []
      uploader = null
      failLogin = false
      failInit = false
      audioHandlers = {}
      eventCallback = null
      loginGate = null
      initGate = null
    },
  }
})

vi.mock('@vois/weila-sdk-core', () => ({
  setLogLevel: () => {},
  setConfigData: () => {},
  WL_ExtEventID: {
    WL_EXT_DEVICE_BINDING_ANSWER_IND: 26,
    WL_EXT_KICKOUT_IND: 27,
  },
  WL_AnswerStatus: {
    ANSWER_NORMAL: 0,
    ANSWER_ACCEPT: 1,
    ANSWER_REJECT: 2,
    ANSWER_IGNORE: 3,
  },
  WL_ConfigID: {
    WL_RES_RING_START_PLAY_ID: 0,
    WL_RES_RING_STOP_PLAY_ID: 1,
    WL_RES_RING_START_RECORD_ID: 2,
    WL_RES_RING_STOP_RECORD_ID: 3,
    WL_RES_DATA_OPUS_WASM_ID: 4,
  },
  createWeilaAudioInitController: (options: WL_AudioInitControllerOptions) => {
    fakes.captureAudioHandlers({
      setInitialized: options.setInitialized,
      onInitialInitError: options.onInitialInitError,
      onDeferredInitError: options.onDeferredInitError,
    })
    return {
      ensureInitialized: async () => true,
      initializeWithUserGestureRetry: () => {},
      reset: () => {},
      isInitialized: () => true,
    }
  },
  WeilaCore: class {
    weila_init(options: WL_InitOptions) {
      return fakes.coreInit(options)
    }

    weila_setFileUploader(next: WL_FileUploader) {
      fakes.setUploader(next)
    }

    weila_onEvent(callback: FakeEventCallback) {
      fakes.captureEventCallback(callback)
    }

    weila_login(account: string, password: string, countryCode: string) {
      return fakes.coreLogin(account, password, countryCode)
    }

    getLoginUserInfo() {
      return fakes.loginResult
    }
  },
}))

vi.mock('~/api/client', () => ({
  weilaUpload: vi.fn(
    async (file: Blob, fileName: string) => `https://uploads.test/${fileName}?size=${file.size}`,
  ),
}))

vi.mock('~/composables/useWebviewDebug', () => ({
  isWebviewDebug: () => document.querySelector('script[src="/__debug/client.js"]') !== null,
}))

async function freshModule() {
  vi.resetModules()
  return await import('~/weila/core')
}

function stubDebugCredentials(): void {
  vi.stubEnv('VITE_DEBUG_CHAT_ACCOUNT', 'debug-account')
  vi.stubEnv('VITE_DEBUG_CHAT_PASSWORD', 'debug-password')
  vi.stubEnv('VITE_DEBUG_CHAT_COUNTRY_CODE', '0')
}

function seedCredentialSession(account: string): void {
  sessionStorage.setItem(
    CREDENTIAL_SESSION_KEY,
    JSON.stringify({ token: 'session-token', account, source: 'credentials' }),
  )
}

function seedSavedCredentials(account: string, password: string): void {
  localStorage.setItem(SAVED_LOGIN_CREDENTIALS_KEY, JSON.stringify([{ account, password }]))
}

beforeEach(() => {
  fakes.reset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  localStorage.clear()
  sessionStorage.clear()
})

describe('weila core bootstrap', () => {
  it('starts idle with a null core', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    expect(weila.getCore()).toBeNull()
    expect(weila.loginState.value).toEqual({ kind: 'idle' })
  })

  it('reaches ready through the dev auto-login', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(weila.getCore()).not.toBeNull()
    expect(fakes.initCalls).toBe(1)
    expect(fakes.loginCalls).toBe(1)
    expect(weila.loginUserInfo.value).toEqual(fakes.loginResult)
    expect(fakes.initOptions[0]?.webSock).toBe('ws://localhost:3000/voischat/bridge')
  })

  it('routes uploads through weilaUpload', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    const { weilaUpload } = await import('~/api/client')

    await weila.startWeilaSession()
    const file = new File(['audio'], 'voice.mp3')
    const uploaded = await fakes.uploader?.(file, 'voice.mp3')

    expect(weilaUpload).toHaveBeenCalledWith(file, 'voice.mp3')
    expect(uploaded).toBe(`https://uploads.test/voice.mp3?size=${file.size}`)
  })

  it('never logs in outside dev and debug builds', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    vi.stubEnv('DEV', false)

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'no-credentials' })
    expect(fakes.loginCalls).toBe(0)
  })

  it('logs in on a debug webview build even outside dev', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    vi.stubEnv('DEV', false)
    const debugScript = document.createElement('script')
    debugScript.src = '/__debug/client.js'
    document.head.append(debugScript)

    try {
      await weila.startWeilaSession()
    } finally {
      debugScript.remove()
    }

    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(fakes.loginCalls).toBe(1)
  })

  it('fails with no-credentials when credentials are missing in dev', async () => {
    const weila = await freshModule()
    vi.stubEnv('VITE_DEBUG_CHAT_ACCOUNT', 'debug-account')
    vi.stubEnv('VITE_DEBUG_CHAT_PASSWORD', '')

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'no-credentials' })
    expect(fakes.loginCalls).toBe(0)
  })

  it('lands on login-failed and retries into ready', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    fakes.setFailLogin(true)

    await weila.startWeilaSession()
    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'login-failed' })

    fakes.setFailLogin(false)
    await weila.startWeilaSession()
    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(fakes.loginCalls).toBe(2)
    expect(fakes.initCalls).toBe(1)
  })

  it('lands on init-failed and keeps the core null', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    fakes.setFailInit(true)

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'init-failed' })
    expect(weila.getCore()).toBeNull()
  })

  it('tracks audioReady through setInitialized in both directions', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    await weila.startWeilaSession()
    expect(weila.audioReady.value).toBe(true)

    fakes.audioHandlers.setInitialized?.(false)
    expect(weila.audioReady.value).toBe(false)

    fakes.audioHandlers.setInitialized?.(true)
    expect(weila.audioReady.value).toBe(true)
  })

  it('does not initialize the sdk without credentials', async () => {
    const weila = await freshModule()
    vi.stubEnv('VITE_DEBUG_CHAT_ACCOUNT', '')
    vi.stubEnv('VITE_DEBUG_CHAT_PASSWORD', '')

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'no-credentials' })
    expect(weila.getCore()).toBeNull()
    expect(fakes.initCalls).toBe(0)
  })

  it('drops the core and fails kicked when the kickout event fires', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    await weila.startWeilaSession()
    expect(weila.getCore()).not.toBeNull()

    fakes.eventCallback?.(27)

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'kicked' })
    expect(weila.getCore()).toBeNull()
    expect(weila.loginUserInfo.value).toBeNull()
  })

  it('collapses concurrent starts into one init and one login', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    await Promise.all([weila.startWeilaSession(), weila.startWeilaSession()])

    expect(fakes.initCalls).toBe(1)
    expect(fakes.loginCalls).toBe(1)
    expect(weila.loginState.value).toEqual({ kind: 'ready' })
  })

  it('retries after a no-credentials attempt once credentials appear', async () => {
    const weila = await freshModule()
    vi.stubEnv('VITE_DEBUG_CHAT_ACCOUNT', '')
    vi.stubEnv('VITE_DEBUG_CHAT_PASSWORD', '')

    await weila.startWeilaSession()
    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'no-credentials' })

    stubDebugCredentials()
    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(fakes.loginCalls).toBe(1)
  })

  it('keeps the kicked failure when a kickout lands during an in-flight login', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    const login = fakes.deferLogin()

    const started = weila.startWeilaSession()
    await vi.waitFor(() => expect(fakes.loginCalls).toBe(1))
    fakes.eventCallback?.(27)
    login.resolve()
    await started

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'kicked' })
    expect(weila.getCore()).toBeNull()
    expect(weila.loginUserInfo.value).toBeNull()
  })

  it('keeps the kicked failure when an in-flight login rejects after a kickout', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const login = fakes.deferLogin()

    const started = weila.startWeilaSession()
    await vi.waitFor(() => expect(fakes.loginCalls).toBe(1))
    fakes.eventCallback?.(27)
    login.reject(new Error('login rejected'))
    await started
    errorSpy.mockRestore()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'kicked' })
    expect(weila.getCore()).toBeNull()
  })

  it('ignores a kick from the dropped core while a retry initializes', async () => {
    const weila = await freshModule()
    stubDebugCredentials()

    await weila.startWeilaSession()
    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    const kickedCallback = fakes.eventCallback
    kickedCallback?.(27)
    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'kicked' })

    const init = fakes.deferInit()
    const retried = weila.startWeilaSession()
    await vi.waitFor(() => expect(fakes.initCalls).toBe(2))
    kickedCallback?.(27)
    expect(weila.loginState.value).toEqual({ kind: 'initializing' })
    init.resolve()
    await retried

    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(weila.getCore()).not.toBeNull()
    expect(fakes.loginCalls).toBe(2)
  })

  it('starts a fresh attempt on retry while the kicked login is still pending', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    const firstLogin = fakes.deferLogin()

    const started = weila.startWeilaSession()
    await vi.waitFor(() => expect(fakes.loginCalls).toBe(1))
    fakes.eventCallback?.(27)
    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'kicked' })
    expect(weila.getCore()).toBeNull()

    const retried = weila.startWeilaSession()
    await vi.waitFor(() => expect(fakes.loginCalls).toBe(2))
    await retried
    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(weila.getCore()).not.toBeNull()

    firstLogin.resolve()
    await started
    expect(weila.loginState.value).toEqual({ kind: 'ready' })
  })

  it('forwards device bind answers to subscribed listeners', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    await weila.startWeilaSession()
    const listener = vi.fn()
    const unsubscribe = weila.onDeviceBindAnswer(listener)
    const deviceInfo = { userId: 42, extensionType: 0 }
    const payload = { status: 1, verifyCode: '123456', deviceInfo, userInfo: { userId: 1 } }

    fakes.eventCallback?.(26, payload)
    fakes.eventCallback?.(26, { ...payload, status: 2 })
    fakes.eventCallback?.(26, { ...payload, status: 3 })
    fakes.eventCallback?.(26, null)

    expect(listener).toHaveBeenNthCalledWith(1, {
      status: 'accepted',
      verifyCode: '123456',
      device: deviceInfo,
    })
    expect(listener).toHaveBeenNthCalledWith(2, {
      status: 'rejected',
      verifyCode: '123456',
      device: deviceInfo,
    })
    expect(listener).toHaveBeenNthCalledWith(3, {
      status: 'ignored',
      verifyCode: '123456',
      device: deviceInfo,
    })
    expect(listener).toHaveBeenCalledTimes(3)

    unsubscribe()
    fakes.eventCallback?.(26, payload)
    expect(listener).toHaveBeenCalledTimes(3)
  })
})

describe('weila credential resolution', () => {
  it('logs in with the saved credentials of the current session', async () => {
    const weila = await freshModule()
    vi.stubEnv('DEV', false)
    seedCredentialSession('13800138000')
    seedSavedCredentials('13800138000', 'saved-pass')

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'ready' })
    expect(fakes.loginArgs[0]).toEqual(['13800138000', 'saved-pass', '86'])
  })

  it('prefers the current session credentials over the debug account', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    seedCredentialSession('user-a')
    seedSavedCredentials('user-a', 'saved-pass')

    await weila.startWeilaSession()

    expect(fakes.loginArgs[0]).toEqual(['user-a', 'saved-pass', '0'])
  })

  it('uses explicit credentials over the session and debug sources', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    seedCredentialSession('user-a')
    seedSavedCredentials('user-a', 'saved-pass')

    await weila.startWeilaSession({
      account: 'user-b',
      password: 'explicit-pass',
      countryCode: '86',
    })

    expect(fakes.loginArgs[0]).toEqual(['user-b', 'explicit-pass', '86'])
  })

  it('falls back to the debug account when the session has no saved credentials', async () => {
    const weila = await freshModule()
    stubDebugCredentials()
    seedCredentialSession('user-a')

    await weila.startWeilaSession()

    expect(fakes.loginArgs[0]).toEqual(['debug-account', 'debug-password', '0'])
  })

  it('fails with no-credentials when the session has no saved credentials outside dev', async () => {
    const weila = await freshModule()
    vi.stubEnv('DEV', false)
    seedCredentialSession('user-a')

    await weila.startWeilaSession()

    expect(weila.loginState.value).toEqual({ kind: 'failed', reason: 'no-credentials' })
    expect(fakes.loginCalls).toBe(0)
  })
})
