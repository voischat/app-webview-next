import './polyfills'
import { enableDebugBridge } from '@vois/webview-bridge/debug'
import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { routes } from 'vue-router/auto-routes'
import App from '~/App.vue'
import { installDiagBeacon } from '~/diag/beacon'
import { i18n, SUPPORTED_LOCALES } from '~/i18n'
import { needsIntlPolyfill } from '~/i18n/intl-polyfill-needed'
import { isWebviewDebug } from '~/composables/useWebviewDebug'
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

const app = createApp(App)
app.use(router)
app.use(i18n)
app.use(createPinia())
app.use(PiniaColada)
app.config.errorHandler = (err) => {
  console.error('[app.errorHandler]', err)
  if (window.__voisProdDiagEmit !== undefined) {
    window.__voisProdDiagEmit(err instanceof Error ? err : String(err))
  }
}

async function mount(): Promise<void> {
  installDiagBeacon()
  if (isWebviewDebug()) enableDebugBridge()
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
