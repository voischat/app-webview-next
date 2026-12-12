import { RuleTester } from 'vite-plus/lint/plugins-dev'
import { describe, it } from 'vite-plus/test'
import { noRuntimeInsetRule } from '../src/rules/no-runtime-inset.ts'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({ languageOptions: { sourceType: 'module' } })

tester.run('no-runtime-inset', noRuntimeInsetRule, {
  valid: [
    'el.style.cssText = "position:absolute;top:0;left:0"',
    'el.style.cssText = "padding-bottom:calc(env(safe-area-inset-bottom,0px) + 1rem)"',
    'el.style.cssText = "box-shadow: inset 0 0 0 1px #fff"',
    'el.style.setProperty("--inset", "0")',
    'el.style.top = "0"',
    'camera.inset = 10',
    'camera.insetBlockStart = 10',
    'h("div", { style: { top: 0 } })',
    'el.innerHTML = `<div style="left:0;top:0">${name}</div>`',
  ],
  invalid: [
    {
      code: 'el.style.cssText = "position:absolute;inset:0;color:#fff"',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style.cssText = "inset-inline-start:0"',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.innerHTML = \'<div style="position:absolute;inset:0">\'',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style.cssText = `top:${y}px;inset-block-start:0`',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style.inset = "0"',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style["inset-inline"] = "0"',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style.setProperty("inset", "0")',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'h("div", { style: { inset: 0 } })',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'el.style.insetBlockStart = "0"',
      errors: [{ messageId: 'runtimeInset' }],
    },
    {
      code: 'h("div", { style: { insetInlineStart: 0 } })',
      errors: [{ messageId: 'runtimeInset' }],
    },
  ],
})
