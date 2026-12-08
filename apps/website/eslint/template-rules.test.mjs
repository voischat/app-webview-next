import { RuleTester } from 'eslint'
import { tsParser } from 'eslint-ts-parser'
import { describe, expect, it } from 'vite-plus/test'
import vueParser from 'vue-eslint-parser'
import { templateRules } from './template-rules.mjs'

RuleTester.describe = describe
RuleTester.it = it

const FILE = 'Template.vue'
const tester = new RuleTester({
  languageOptions: {
    parser: vueParser,
    parserOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      extraFileExtensions: ['.vue'],
    },
  },
})

const sfc = (template) => ({ code: `<template>${template}</template>`, filename: FILE })

const inset = templateRules.rules['no-template-inset']
const dynamic = templateRules.rules['no-dynamic-blocked-utility']

tester.run('no-dynamic-blocked-utility', dynamic, {
  valid: [
    sfc('<div :class="\'text-small\'" />'),
    sfc('<div :class="{ \'text-body\': on }" />'),
    sfc('<div class="grid" />'),
  ],
  invalid: [
    {
      ...sfc('<div :class="\'grid gap-2\'" />'),
      errors: [{ messageId: 'inBlocklist' }, { messageId: 'inBlocklist' }],
    },
    {
      ...sfc("<div :class=\"['text-xs', on && 'text-body']\" />"),
      errors: [{ messageId: 'inBlocklist' }],
    },
    { ...sfc('<div :class="{ \'md:!gap-4\': on }" />'), errors: [{ messageId: 'inBlocklist' }] },
    {
      ...sfc('<div :class="`min-h-[calc(100svh-3.5rem)]`" />'),
      errors: [{ messageId: 'inBlocklist' }],
    },
  ],
})

tester.run('no-template-inset', inset, {
  valid: [
    sfc('<div style="top:0" :style="{ top: 0 }" />'),
    sfc(
      '<div style="box-shadow: inset 0 0 0 1px #fff; padding-bottom: calc(env(safe-area-inset-bottom, 0px))" />',
    ),
    sfc('<div :style="{ insetShadow: 0 }" />'),
  ],
  invalid: [
    {
      ...sfc('<div style="position:absolute;inset:0" />'),
      errors: [{ messageId: 'runtimeInset' }],
    },
    { ...sfc('<div :style="{ insetInlineStart: 0 }" />'), errors: [{ messageId: 'runtimeInset' }] },
    {
      ...sfc('<div :style="\'position:absolute;inset-block-start:0\'" />'),
      errors: [{ messageId: 'runtimeInset' }],
    },
  ],
})

it('labels both rules under the vois plugin', () => {
  expect(Object.keys(templateRules.rules).sort()).toEqual([
    'no-dynamic-blocked-utility',
    'no-template-inset',
  ])
})
