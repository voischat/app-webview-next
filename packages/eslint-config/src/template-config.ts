import unocss from '@unocss/eslint-plugin'
import type { Linter } from 'eslint'
import vueParser from 'vue-eslint-parser'
import { tsParser } from '../parser.ts'
import { createDynamicBlockedUtilityRule, templateRules } from './template-rules.ts'
import type { BlocklistEntry } from './template-rules.ts'

/** One line of `uno.blocklist.json`, the only input this preset reads from the app. */
interface BlockedUtilityEntry {
  pattern: string
  message: string
}

interface TemplateConfigInput {
  blocklist: BlockedUtilityEntry[]
  unoConfigPath: string
}

/** The value type ESLint's flat config wants under `plugins`, without naming the core interface. */
type LintPlugin = NonNullable<Linter.Config['plugins']>[string]

/** The plugin half of the package's flat config, typed `any` there and a plugin here. */
const unocssPlugin: LintPlugin = unocss.configs.flat.plugins.unocss

export function templateConfig({ blocklist, unoConfigPath }: TemplateConfigInput): Linter.Config[] {
  const entries: BlocklistEntry[] = blocklist.map(({ pattern, message }) => [
    new RegExp(pattern),
    { message },
  ])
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
      plugins: {
        '@unocss': unocssPlugin,
        vois: {
          meta: templateRules.meta,
          rules: {
            ...templateRules.rules,
            'no-dynamic-blocked-utility': createDynamicBlockedUtilityRule(entries),
          },
        },
      },
      rules: {
        '@unocss/blocklist': 'error',
        'vois/no-template-inset': 'error',
        'vois/no-dynamic-blocked-utility': 'error',
        'vois/no-scoped-slot-selector': 'error',
      },
      settings: { unocss: { configPath: unoConfigPath } },
    },
  ]
}
