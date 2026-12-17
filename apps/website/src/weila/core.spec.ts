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

interface FakeAudioHandlers {
  setInitialized?: (initialized: boolean) => void
  onInitialInitError?: (error: Error) => void
  onDeferredInitError?: (error: Error) => void
}

const fakes = vi.hoisted(() => {
  let loginCalls = 0
  let initCalls = 0
  let initOptions: WL_InitOptions[] = []
  let uploader: WL_FileUploader | null = null
  let failLogin = false
  let failInit = false
  let audioHandlers: FakeAudioHandlers = {}
  let eventCallback: ((eventId: number) => void) | null = null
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
    coreInit(options: WL_InitOptions): boolean {
      initCalls += 1
      initOptions.push(options)
      if (failInit) throw new Error('init failed')
      return true
    },
    setUploader(next: WL_FileUploader): void {
      uploader = next
    },
    async coreLogin(): Promise<{ userId: number; nick: string }> {
      loginCalls += 1
      if (failLogin) throw new Error('login failed')
      return loginResult
    },
    captureAudioHandlers(handlers: FakeAudioHandlers): void {
      audioHandlers = handlers
    },
    captureEventCallback(callback: (eventId: number) => void): void {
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
      uploader = null
      failLogin = false
      failInit = false
      audioHandlers = {}
      eventCallback = null
    },
  }
})

vi.mock('@vois/weila-sdk-core', () => ({
  setLogLevel: () => {},
  setConfigData: () => {},
  WL_ExtEventID: { WL_EXT_KICKOUT_IND: 27 },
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

    weila_onEvent(callback: (eventId: number) => void) {
      fakes.captureEventCallback(callback)
    }

    weila_login() {
      return fakes.coreLogin()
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
}

beforeEach(() => {
  fakes.reset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

afterEach(() => {
  vi.unstubAllEnvs()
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
})
