import { RuleTester } from 'vite-plus/lint/plugins-dev'
import { describe, it } from 'vite-plus/test'
import { noCommentsRule } from '../src/rules/no-comments.ts'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({
  languageOptions: { sourceType: 'module', parserOptions: { lang: 'ts' } },
  recursive: true,
})

tester.run('no-comments', noCommentsRule, {
  valid: [
    'const value = 1',
    '// @ts-expect-error the fixture is intentionally mistyped\nconst value: number = "x"',
    '// @ts-ignore\nconst value: number = "x"',
    '// @vitest-environment jsdom\nconst value = 1',
    '// eslint-disable-next-line no-var\nvar value = 1',
    '// oxlint-disable-next-line no-var\nvar value = 1',
    '/* vite-ignore */\nconst value = 1',
    '// SAFETY: the parser returns a number for this field\nconst value = input as number',
    '// SAFETY: the parser returns a number for this field\n// and the server rejects any other shape.\nconst value = input as number',
    '/* SAFETY: checked by the caller */\nconst value = input as number',
    '/// <reference types="node" />\nconst value = 1',
    '/* @__PURE__ */ const value = factory()',
    '#!/usr/bin/env node\nconst value = 1',
    '/** @constraint */\nexport const bounded = () => true',
    '/** @always */\nexport const step = () => true',
  ],
  invalid: [
    {
      code: '// @always narration\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '/** @always because */\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '// narration\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: 'const value = 1 // trailing',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '/** Documents a local. */\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '/* block */\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '// TODO later\nconst value = 1',
      errors: [{ messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: '// narration\n// more narration\nconst value = 1',
      errors: [{ messageId: 'comment' }, { messageId: 'comment' }],
      output: 'const value = 1',
    },
    {
      code: 'const a = 1 // first\nconst b = 2 // second',
      errors: [{ messageId: 'comment' }, { messageId: 'comment' }],
      output: 'const a = 1\nconst b = 2',
    },
  ],
})
