import unocss from '@unocss/eslint-plugin'
import vueParser from 'vue-eslint-parser'
import { tsParser } from '../parser.mjs'
import { templateRules } from './template-rules.mjs'

export function templateConfig({ blocklist, unoConfigPath }) {
  const entries = blocklist.map(({ pattern, message }) => [new RegExp(pattern), message])
  return [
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
        'vois/no-scoped-slot-selector': 'error',
      },
      settings: { unocss: { configPath: unoConfigPath }, vois: { blocklist: entries } },
    },
  ]
}
