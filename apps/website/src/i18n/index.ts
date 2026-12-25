import { setGlobalConfig } from 'valibot'
import { createI18n } from 'vue-i18n'
import { watch } from 'vue'
import en from './locales/en.json'
import zhCN from './locales/zh-CN.json'
import zhTW from './locales/zh-TW.json'

import '@valibot/i18n/zh-CN'
import '@valibot/i18n/zh-TW'

export const DEFAULT_LOCALE = 'en' as const
export const SUPPORTED_LOCALES = ['en', 'zh-CN', 'zh-TW'] as const

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number]

export const messages = {
  en,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
}

export function isSupportedLocale(locale: string | null | undefined): locale is SupportedLocale {
  return SUPPORTED_LOCALES.some((supported) => supported === locale)
}

function syncValibotLocale(locale: string): void {
  if (isSupportedLocale(locale)) {
    setGlobalConfig({ lang: locale })
  }
}

function syncDocument(locale: string): void {
  if (!globalThis.document) return
  document.documentElement.lang = locale
  document.title = 'VOIS'
}

function syncLocale(locale: string): void {
  syncValibotLocale(locale)
  syncDocument(locale)
}

export const i18n = createI18n({
  legacy: false,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages,
})

syncLocale(i18n.global.locale.value)
watch(() => i18n.global.locale.value, syncLocale)
