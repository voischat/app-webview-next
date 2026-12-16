interface ImportMetaEnv {
  readonly VITE_APP_ID: string
  readonly VITE_APP_KEY: string
  readonly VITE_AMAP_KEY?: string
  readonly VITE_AMAP_SECURITY_CODE?: string
  readonly VITE_DEBUG_CHAT_ACCOUNT?: string
  readonly VITE_DEBUG_CHAT_PASSWORD?: string
  readonly VITE_DEBUG_CHAT_COUNTRY_CODE?: string
  readonly VITE_WEB_SOCK?: string
  readonly APP_VERSION: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
