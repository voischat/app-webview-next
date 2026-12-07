import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp, h, type App, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { messages } from '~/i18n'
import { installJsdomStubs } from './jsdom'

/** A page mounted by `mountPage`; pass it to `disposePage` when done. */
export interface MountedPage {
  app: App
  router: Router
  host: HTMLElement
}

/** The route record a page is mounted on and the url the test opens. */
export interface MountPageOptions {
  path: string
  url: string
}

/**
 * Mounts the real page behind a real router, Pinia Colada, and the shipped i18n
 * messages, so a test exercises the page's own wiring instead of a stub of it.
 * Sibling routes the page links to resolve to an empty stub: this harness mounts
 * one page, and a page's links must not warn about routes it never registered.
 */
export async function mountPage(page: Component, options: MountPageOptions): Promise<MountedPage> {
  installJsdomStubs()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: options.path, component: page },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  const i18n = createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages })
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp({ render: () => h(RouterView) })
  app.use(createPinia())
  app.use(PiniaColada)
  app.use(router)
  app.use(i18n)
  await router.push(options.url)
  await router.isReady()
  app.mount(host)
  return { app, router, host }
}

/** Waits one macrotask so query effects and the render they cause have landed. */
export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30))
}

/** Unmounts the app and drops its host element. */
export function disposePage(mounted: MountedPage): void {
  mounted.app.unmount()
  mounted.host.remove()
}
