interface ImportMetaEnv {
  readonly VITE_APP_ID: string
  readonly VITE_APP_KEY: string
  readonly VITE_AMAP_KEY?: string
  readonly VITE_AMAP_SECURITY_CODE?: string
  /** `package.json` version, set by `vite.config.ts`; no `.env` file holds it. */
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
