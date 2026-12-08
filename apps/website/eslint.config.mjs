import unocss from '@unocss/eslint-plugin'
import { tsParser } from 'eslint-ts-parser'
import vueParser from 'vue-eslint-parser'
import { templateRules } from './eslint/template-rules.mjs'

export default [
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsParser,
        ecmaVersion: 'latest',
        sourceType: 'module',
        extraFileExtensions: ['.vue'],
      },
    },
    plugins: { '@unocss': unocss, vois: templateRules },
    rules: {
      '@unocss/blocklist': 'error',
      'vois/no-template-inset': 'error',
      'vois/no-dynamic-blocked-utility': 'error',
    },
    settings: { unocss: { configPath: './uno.config.ts' } },
  },
]
