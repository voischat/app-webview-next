import { createRequire } from 'node:module'
import { customPlugin, customRules } from 'oxlint-config'
import { configDefaults, defineConfig } from 'vite-plus'

// Root tests mount SFCs, so reuse the website's Vue plugin rather than a second root dependency.
const websiteRequire = createRequire(new URL('./apps/website/package.json', import.meta.url))
const vue = websiteRequire('@vitejs/plugin-vue').default

export default defineConfig({
  plugins: [vue()],
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    // Gitignored agent worktrees are separate checkouts, not this project's tests.
    exclude: [...configDefaults.exclude, '**/.claude/worktrees/**'],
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
      'packages/oxlint-config/src/**',
      'apps/docs/**',
      'docs/**/*.md',
      'api-reference/**',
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
      'slop/max-comment-length': 'error',
      'slop/no-chained-type-assertions': 'error',
      'slop/no-em-dash': 'error',
      'slop/no-jargon': 'error',
      'slop/no-static-only-class': 'error',
      'slop/no-trivial-functions': 'error',
      'slop/no-trivial-type-aliases': 'error',
      'slop/prefer-jsdoc': 'error',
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
        files: ['apps/website/src/composables/usePageBack.ts'],
        rules: { 'no-restricted-properties': 'off' },
      },
      {
        files: [
          'packages/oxlint-config/tests/no-runtime-inset.test.ts',
          'packages/eslint-config/tests/template-rules.test.mjs',
        ],
        rules: { 'anti-slop/no-runtime-inset': 'off' },
      },
    ],
    ignorePatterns: [
      'apps/docs/**',
      '.agents/skills/**',
      '.claude/skills/**',
      'packages/oxlint-config/src/**',
    ],
  },
  run: {
    cache: true,
    tasks: {
      // 联网拉取两个分享的快照，缓存会重放过期结果
      'docs:apipost': {
        command: 'node packages/apipost/src/cli.ts pull',
        cache: false,
      },
      // 只比较，不写文件；0 无变化 / 1 有变化 / 2 失败
      'docs:apipost:diff': {
        command: 'node packages/apipost/src/cli.ts diff',
        cache: false,
      },
    },
  },
  resolve: {
    alias: {
      '~/': new URL('./apps/website/src/', import.meta.url).pathname,
    },
  },
})
