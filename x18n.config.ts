import { defineConfig } from '@x18n/core'

export default defineConfig({
  sourceLocale: 'zh-CN',
  presets: ['vue-i18n'],
  usage: { exclude: ['apps/website/src/vendor/**'] },
  ignoreKeys: [
    'feedback.*',
    'report.*',
    'profile.block',
    'profile.exitGroup',
    'profile.location',
    'language.*',
    'reportTarget.reasons',
  ],
  resources: [
    {
      pattern: 'apps/website/src/i18n/locales/{locale}.{ext}',
    },
  ],
})
