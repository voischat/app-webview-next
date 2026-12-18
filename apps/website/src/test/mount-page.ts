import { PiniaColada } from '@pinia/colada'
import { createPinia } from 'pinia'
import { createApp, h, type App, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { messages } from '~/i18n'
import { installJsdomStubs } from './jsdom'

export interface MountedPage {
  app: App
  router: Router
  host: HTMLElement
}

export interface MountPageOptions {
  path: string
  url: string
  name?: string
  locale?: string
}

export async function mountPage(page: Component, options: MountPageOptions): Promise<MountedPage> {
  installJsdomStubs()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: options.path, name: options.name, component: page },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  const i18n = createI18n({
    legacy: false,
    locale: options.locale ?? 'en',
    fallbackLocale: 'en',
    messages,
  })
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

export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30))
}

export function disposePage(mounted: MountedPage): void {
  mounted.app.unmount()
  mounted.host.remove()
}
