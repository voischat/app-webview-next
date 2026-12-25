import { RuleTester } from 'eslint'
import { describe, expect, it } from 'vite-plus/test'
import vueParser from 'vue-eslint-parser'
import { tsParser } from '../parser.ts'
import { createDynamicBlockedUtilityRule, templateRules } from '../src/template-rules.ts'

RuleTester.describe = describe
RuleTester.it = it

const BLOCKLIST: [RegExp, { message: string }][] = [
  [/^(inline-)?grid(-|$)/, { message: 'Use flex instead of grid.' }],
  [/^gap(-|$)/, { message: 'Use space-* or margin instead of gap.' }],
  [
    /(?:s|d|l)v(?:h|w|min|max)(?![a-z])/,
    { message: 'Use vh/screen instead of these viewport units.' },
  ],
  [/^text-xs(\/|$)/, { message: 'Use the text scale instead of text-xs.' }],
]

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

const sfc = (template: string) => ({
  code: `<template>${template}</template>`,
  filename: 'Template.vue',
})

const inset = templateRules.rules['no-template-inset']
const dynamic = createDynamicBlockedUtilityRule(BLOCKLIST)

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

it('registers every template rule', () => {
  expect(Object.keys(templateRules.rules).sort()).toEqual([
    'no-css-layer',
    'no-markup-comments',
    'no-scoped-slot-selector',
    'no-template-inset',
    'no-unsupported-motion',
  ])
})

tester.run('no-markup-comments', templateRules.rules['no-markup-comments'], {
  valid: [
    '<template><div /></template>',
    '<template><div /></template>\n<style>.x { color: red }</style>',
    '<script setup lang="ts">const url = "https://example.test/#/a"</script><template><div /></template>',
  ],
  invalid: [
    {
      code: '<template><!-- narration --><div /></template>',
      errors: [{ messageId: 'comment' }],
      output: '<template><div /></template>',
    },
    {
      code: '<template><div /></template>\n<style>/* narration */.x { color: red }</style>',
      errors: [{ messageId: 'comment' }],
      output: '<template><div /></template>\n<style>.x { color: red }</style>',
    },
    {
      code: '<template><!-- a --><div /><!-- b --></template>',
      errors: [{ messageId: 'comment' }, { messageId: 'comment' }],
      output: '<template><div /></template>',
    },
  ],
})

const sfcWithStyle = (style: string, template = '<div />') => ({
  code: `<template>${template}</template>\n${style}`,
  filename: 'Template.vue',
})

tester.run('no-scoped-slot-selector', templateRules.rules['no-scoped-slot-selector'], {
  valid: [
    sfcWithStyle("<style>[data-slot='toast-region'] { translate: none }</style>"),
    sfcWithStyle('<style scoped>.toast { color: red }</style>'),
    sfcWithStyle('<style scoped>/* [data-slot] stays global */.toast { color: red }</style>'),
    sfcWithStyle('<style scoped>.x { color: red }</style>', '<div data-slot="x" />'),
  ],
  invalid: [
    {
      ...sfcWithStyle("<style scoped>[data-slot='toast-region'] { translate: none }</style>"),
      errors: [{ messageId: 'scopedSlot' }],
    },
    {
      ...sfcWithStyle("<style scoped>:deep([data-slot='toast-list']) { margin: 0 }</style>"),
      errors: [{ messageId: 'scopedSlot' }],
    },
    {
      ...sfcWithStyle("<style scoped>.sheet [data-slot='dialog-content'] { color: red }</style>"),
      errors: [{ messageId: 'scopedSlot' }],
    },
    {
      ...sfcWithStyle(
        "<style scoped>[data-slot='a'] { top: 0 } [data-slot='b'] { top: 1px }</style>",
      ),
      errors: [{ messageId: 'scopedSlot' }, { messageId: 'scopedSlot' }],
    },
  ],
})

tester.run('no-css-layer', templateRules.rules['no-css-layer'], {
  valid: [
    sfcWithStyle('<style>.toast { color: red }</style>'),
    sfcWithStyle('<style>@media (min-width: 100px) { .toast { color: red } }</style>'),
    sfcWithStyle('<style>@import "@vois/shared.css";</style>'),
    sfcWithStyle('<style>@import "@vois/shared.css" screen;</style>'),
    sfcWithStyle('<style>/* @layer ui-sdk stays out */.toast { color: red }</style>'),
  ],
  invalid: [
    {
      ...sfcWithStyle('<style>@layer ui-sdk { .toast { color: red } }</style>'),
      errors: [{ messageId: 'cssLayer' }],
    },
    {
      ...sfcWithStyle('<style>@layer ui-sdk;</style>'),
      errors: [{ messageId: 'cssLayer' }],
    },
    {
      ...sfcWithStyle('<style>@import "@vois/shared.css" layer(theme);</style>'),
      errors: [{ messageId: 'cssLayer' }],
    },
    {
      ...sfcWithStyle('<style>@import "@ui-sdk/core/layer.css";</style>'),
      errors: [{ messageId: 'layeredSdkCss' }],
    },
    {
      ...sfcWithStyle('<style scoped>@import "@ui-sdk/core/web.css";</style>'),
      errors: [{ messageId: 'layeredSdkCss' }],
    },
    {
      ...sfcWithStyle('<style>@import "@ui-sdk/core/layer.css" layer(theme);</style>'),
      errors: [{ messageId: 'cssLayer' }, { messageId: 'layeredSdkCss' }],
    },
    {
      ...sfcWithStyle(
        '<style>@layer base { .a { top: 0 } } @layer ui-sdk { .b { top: 1px } }</style>',
      ),
      errors: [{ messageId: 'cssLayer' }, { messageId: 'cssLayer' }],
    },
  ],
})

tester.run('no-unsupported-motion', templateRules.rules['no-unsupported-motion'], {
  valid: [
    sfcWithStyle('<style>.x { transition: transform 320ms var(--ease-drawer); }</style>'),
    sfcWithStyle('<style>.x { transition: opacity 200ms ease; }</style>'),
    sfcWithStyle('<style>.x { transition-property: transform, opacity; }</style>'),
    sfcWithStyle('<style>.x { transition-timing-function: linear; }</style>'),
    sfcWithStyle('<style>.x { background: linear-gradient(180deg, red, blue); }</style>'),
    sfcWithStyle('<style>.x { background-image: repeating-linear-gradient(red, blue); }</style>'),
    sfcWithStyle('<style>.x { transform: translateY(4px) rotate(2deg) scale(0.97); }</style>'),
    sfcWithStyle('<style>.x { translate: none; }</style>'),
    sfcWithStyle('<style>.x { translate: none !important; }</style>'),
    sfcWithStyle('<style>.x[data-starting-style] { opacity: 0; }</style>'),
    sfcWithStyle(
      '<style>/* @starting-style translate: 0 scale: 1 linear(0, 1) transition: all */ .x { color: red }</style>',
    ),
    sfcWithStyle('<style scoped>.x { transition: opacity 200ms var(--ease-out); }</style>'),
    sfc('<div class="transition-transform ease-[var(--ease-out)]" />'),
    sfc('<div :class="\'transition-colors duration-150\'" />'),
    sfc('<div class="duration-150 active:scale-[0.97] motion-reduce:transition-none" />'),
    sfc('<div class="bg-[url(starting:foo)]" />'),
    sfc('<div style="transition: transform 200ms var(--ease-out)" />'),
    sfc('<div :style="{ transition: \'transform 200ms var(--ease-out)\' }" />'),
    sfc('<div :style="{ transform: \'translateY(2px)\' }" />'),
    sfc('<div style="translate: none" />'),
  ],
  invalid: [
    {
      ...sfcWithStyle('<style>@starting-style { .x { opacity: 0 } }</style>'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfcWithStyle('<style scoped>@starting-style { .x { opacity: 0 } }</style>'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfcWithStyle(
        "<style>@property --fade { syntax: '<number>'; inherits: false; initial-value: 0 }</style>",
      ),
      errors: [{ messageId: 'propertyRule' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition-behavior: allow-discrete; }</style>'),
      errors: [{ messageId: 'discreteTransition' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition: opacity 200ms allow-discrete; }</style>'),
      errors: [{ messageId: 'discreteTransition' }],
    },
    {
      ...sfcWithStyle('<style>.x { animation-timeline: scroll(); }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { scroll-timeline-name: --fade; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { view-timeline: --fade block; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { view-transition-name: card; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>@view-transition { navigation: auto; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition: transform 200ms linear(0, 0.5, 1); }</style>'),
      errors: [{ messageId: 'linearEasing' }],
    },
    {
      ...sfcWithStyle('<style>.x { animation-timing-function: linear(0, 1); }</style>'),
      errors: [{ messageId: 'linearEasing' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition: all 200ms ease; }</style>'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition-property: all; }</style>'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfcWithStyle('<style>.x { transition: opacity 200ms, all 100ms; }</style>'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfcWithStyle('<style>.x { translate: 0 10px; }</style>'),
      errors: [{ messageId: 'transformProperty' }],
    },
    {
      ...sfcWithStyle('<style scoped>.x { scale: 0.97; }</style>'),
      errors: [{ messageId: 'transformProperty' }],
    },
    {
      ...sfcWithStyle('<style>.x { rotate: 5deg; }</style>'),
      errors: [{ messageId: 'transformProperty' }],
    },
    {
      ...sfcWithStyle('<style>.x { translate: none; scale: 0.9; }</style>'),
      errors: [{ messageId: 'transformProperty' }],
    },
    {
      ...sfc('<div class="starting:opacity-0" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div class="hover:starting:opacity-0" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div class="duration-150 starting:opacity-0" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div :class="\'starting:opacity-0\'" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div :class="`hover:starting:opacity-0`" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div :class="{ \'md:starting:opacity-0\': open }" />'),
      errors: [{ messageId: 'startingStyle' }],
    },
    {
      ...sfc('<div style="transition: all 200ms" />'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfc('<div :style="\'transition: all 200ms\'" />'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfc('<div :style="{ transition: \'all 200ms\' }" />'),
      errors: [{ messageId: 'transitionAll' }],
    },
    {
      ...sfc('<div :style="{ scale: 1.1 }" />'),
      errors: [{ messageId: 'transformProperty' }],
    },
    {
      ...sfc('<div style="transition-timing-function: linear(0, 0.5, 1)" />'),
      errors: [{ messageId: 'linearEasing' }],
    },
    {
      ...sfcWithStyle('<style>.x { animation-composition: add; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { animation-range: entry 25% cover 50%; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
    {
      ...sfcWithStyle('<style>.x { timeline-scope: --fade; }</style>'),
      errors: [{ messageId: 'timeline' }],
    },
  ],
})
