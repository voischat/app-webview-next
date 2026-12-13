import './polyfills'
import { enableDebugBridge } from '@vois/webview-bridge/debug'
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import App from '~/App.vue'
import { i18n, SUPPORTED_LOCALES } from '~/i18n'
import { needsIntlPolyfill } from '~/i18n/intl-polyfill-needed'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
import { installDebugSimulator, replaySimScript, shouldSimulate } from '~/bridge/debug-simulator'
import { markSessionStart } from '~/composables/usePageBack'
import { whenWebviewBridge } from '~/composables/useWebviewBridge'
import { deviceEntryTarget } from '~/utils/device-entry'
import { installPopupStacking } from '~/utils/popup-stacking'
import '@unocss/reset/tailwind.css'
import 'virtual:uno.css'
import '~/styles/base.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes,
})

markSessionStart()

router.beforeEach((to) => {
  const target = deviceEntryTarget(to.path, to.query)
  return target ? { ...target, replace: true } : undefined
})

router.afterEach(() => {
  replaySimScript()
})

const app = createApp(App)
app.use(router)
app.use(i18n)
app.use(createPinia())
app.use(PiniaColada)
declare global {
  interface Window {
    __voisDiagEmitError?: (payload: {
      errorSource: string
      message: string
      stack?: string
    }) => void
  }
}

app.config.errorHandler = (err) => {
  console.error('[app.errorHandler]', err)
  const diagEmit = window.__voisDiagEmitError
  if (diagEmit !== undefined) {
    diagEmit({
      errorSource: 'vue',
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : '',
    })
  }
}

async function mount(): Promise<void> {
  if (isWebviewDebug()) {
    const simulator = enableDebugBridge(
      undefined,
      shouldSimulate(window.location.search, window.location.hash),
    )
    if (simulator) installDebugSimulator(simulator)
  }
  void whenWebviewBridge()
  installPopupStacking()

  try {
    if (needsIntlPolyfill(SUPPORTED_LOCALES)) await import('~/i18n/intl-polyfill')
  } catch (error) {
    console.error('[intl] polyfill failed to load', error)
  }
  await router.isReady()
  app.mount('#app')
}

void mount()
