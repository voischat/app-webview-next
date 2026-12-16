import type { WeilaUiI18nContext } from '@vois/weila-sdk-ui/i18n'
import { provideWeilaUiI18n } from '@vois/weila-sdk-ui/i18n'
import { watch } from 'vue'
import { i18n } from '~/i18n'

export function useWeilaUiLocale(): WeilaUiI18nContext {
  const context = provideWeilaUiI18n()
  watch(
    () => i18n.global.locale.value,
    (locale) => {
      context.setLocale(locale)
    },
    { immediate: true },
  )
  return context
}
