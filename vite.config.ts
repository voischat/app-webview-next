import { createRequire } from 'node:module'
import { customPlugin, customRules } from 'lint-config'
import { configDefaults, defineConfig } from 'vite-plus'

const websiteRequire = createRequire(new URL('./apps/website/package.json', import.meta.url))
const vue = websiteRequire('@vitejs/plugin-vue').default

export default defineConfig({
  plugins: [vue()],
  test: {
    clearMocks: false,
    exclude: [...configDefaults.exclude, '**/.claude/worktrees/**', 'apps/website/**'],
  },
  staged: {
    '*': 'vp check --fix',
    'apps/website/src/**/*.vue': () => 'pnpm --filter website run lint:template',
  },
  fmt: {
    semi: false,
    singleQuote: true,
    ignorePatterns: [
      '.agents/skills/**',
      '.claude/skills/**',
      '.pi/skills/**',
      'apps/website/src/vendor/**',
      'packages/lint-config/src/rules/**',
      'packages/lint-config/src/shared/**',
      'apps/docs/**',
      'docs/**/*.md',
      'api-reference/**',
      'apps/website/scripts/verify/audioworklet-wpt/vendor/**',
    ],
  },
  lint: {
    jsPlugins: [
      { name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' },
      customPlugin,
      { name: 'slop', specifier: 'eslint-plugin-slop' },
    ],
    settings: {
      slop: {
        inspection: { mode: 'recent-changes', tracebackCommits: 5 },
      },
    },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'slop/no-chained-type-assertions': 'error',
      'slop/no-em-dash': 'error',
      'slop/no-static-only-class': 'error',
      'slop/no-trivial-functions': 'error',
      'slop/no-trivial-type-aliases': 'error',
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@ui-sdk/core/layer.css',
              message:
                'layer.css ships layered rules and syntax Chrome 70 drops. Write the needed CSS unlayered.',
            },
            {
              name: '@ui-sdk/core/web.css',
              message:
                'web.css ships layered rules and syntax Chrome 70 drops. Write the needed CSS unlayered.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'router',
          property: 'back',
          message:
            'Use usePageBack().goBack() instead of router.back(). Only that path sends native the close-page handshake.',
        },
        {
          object: 'router',
          property: 'go',
          message:
            'Use usePageBack().goBack() instead of router.go(). Only that path sends native the close-page handshake.',
        },
      ],
      ...customRules,
    },
    options: { typeAware: true, typeCheck: true },
    overrides: [
      {
        files: ['verification/**/*.tla.ts'],
        rules: {
          'anti-slop/require-safety-comment-for-type-assertion': 'off',
          'eslint/no-unassigned-vars': 'off',
        },
      },
      {
        files: ['apps/website/src/composables/usePageBack.ts'],
        rules: { 'no-restricted-properties': 'off' },
      },
      {
        files: [
          'packages/lint-config/tests/no-runtime-inset.test.ts',
          'packages/lint-config/tests/template-rules.test.ts',
        ],
        rules: { 'anti-slop/no-runtime-inset': 'off' },
      },
    ],
    ignorePatterns: [
      'apps/docs/**',
      'apps/website/src/vendor/**',
      '.agents/skills/**',
      '.claude/skills/**',
      '.pi/skills/**',
      'packages/lint-config/src/rules/**',
      'packages/lint-config/src/shared/**',
      'apps/website/scripts/verify/audioworklet-wpt/vendor/**',
    ],
  },
  run: {
    cache: true,
    tasks: {
      'docs:apipost': {
        command: 'pnpm exec apipost pull',
        cache: false,
      },
      'docs:apipost:diff': {
        command: 'pnpm exec apipost diff',
        cache: false,
      },
    },
  },
})
