---
name: maintain-lint-guards
description: 'Add or audit the guards that stop unsupported CSS utilities and runtime-only CSS properties from shipping. Use when a legacy-target regression traces to a utility or an inline style an old WebView drops, when adding or reviewing a blocklist entry or template rule, or for a periodic audit.'
---

# Maintain lint guards

A utility the Chrome 70 target cannot support is blocked in three places.

| Layer         | Source                                                   | Catches                                            | Visible failure                                 |
| ------------- | -------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| Blocklist     | `apps/website/uno.blocklist.json`                        | the data: a pattern and its replacement message    | none by itself                                  |
| ESLint        | `apps/website/eslint.config.mjs`                         | a blocked utility in a `.vue` template, or a `[data-slot]` selector in a scoped style block                    | `vp run lint:template` names the class and rule |
| Matcher tests | `packages/lint-config/tests/guards/banned-utilities.test.ts`        | a broken blocklist pattern                         | `vp test`                                       |

`@unocss/blocklist` checks static `class` attributes and valueless attributes, and prints the entry's message. `vois/no-dynamic-blocked-utility` (in `packages/lint-config/src/template-rules.ts`) checks string literals inside bound `:class`, with the same message. The preset bakes `uno.blocklist.json` into it through `createDynamicBlockedUtilityRule`, so the rule reads no ESLint settings. The UnoCSS generator skips a blocked class and the editor extension only drops it from autocomplete, so no message appears there. The ESLint rules are the only place a reason appears.

Oxlint handles script-level rules. Its JavaScript plugins receive only script nodes for a `.vue` file, and its built-in `vue/*` rules are all script-level, so template checks must live in ESLint. `anti-slop/no-runtime-inset` bans `inset` in styles written by script; `vois/no-template-inset` covers `style` and `:style` in templates.

A missing JavaScript API is not a blocklist rule. Add or extend a polyfill in `apps/website/src/polyfills.ts` instead, as the Chrome 92 `Object.hasOwn` gap did.

## Add a guard

1. **Find the first unsupported token.** Trace the symptom to the utility, not the component that rendered it. The target is Chrome 70. `gap` arrived in Chrome 84. `svh`, `dvh`, and `lvh` arrived in Chrome 108, and an older engine drops the whole declaration that uses one.
2. **Add one entry to `uno.blocklist.json`.** Write the pattern so arbitrary values match (`h-[calc(100svh-3.5rem)]`), and give it a message that names the replacement.
3. **Sweep every usage.** Run `rg -n '<token>' apps/website/src`. Replace with a supported unit (`vh`, `screen`) or a pinned/fixed layout. Reuse or add a named shortcut such as `map-viewport`; do not copy the class string.
4. **Prove it red, then green.** Write the bad class into a temporary `.vue` under `apps/website/src/pages/`, run `vp run lint:template`, capture the failure line, delete the probe, rerun. `vp check` alone is not proof.
5. **Check the artifact.** Run `vp run website#build`, then `rg -o '<banned token>' apps/website/dist/assets/*.css` must print nothing, and the replacement must appear.
6. **Run the gate.** `vp run ready` exits 0 on the committed tree.

## Runtime-only CSS

Some properties pass the build and still vanish on old engines. `cssTarget` lowers `inset-0` to `top`, `right`, `bottom`, and `left` in CSS files, so the utility is safe. Nothing lowers a style that script or a template writes, so those are rule targets, not blocklist entries.

- The property arrives as a CSS string, a `style` object, or a `style.inset` write. Script shapes go in an Oxlint rule (`packages/lint-config/src/rules/`). Template shapes go in `packages/lint-config/src/template-rules.ts`.
- Do not add the utility to the blocklist. The class would emit no CSS on every browser while the unsafe inline form stayed unguarded.

## Scoped SDK selectors

`vois/no-scoped-slot-selector` (in `packages/lint-config/src/template-rules.ts`, tests in `packages/lint-config/tests/template-rules.test.ts`) bans `[data-slot]` selectors inside `<style scoped>` blocks. The legacy bundle, which engines below `import.meta.resolve` (Chrome < 105) load, does not forward a component's scope id to SDK-rendered roots, so such a selector silently never matches there. Write SDK slot rules in `apps/website/src/styles/base.css`; it holds the toast-region `translate` suppression this rule guards.

## CSS layers

`vois/no-css-layer` (in `packages/lint-config/src/template-rules.ts`, tests in `packages/lint-config/tests/template-rules.test.ts`) bans `@layer` at-rules, `layer(...)` import modifiers, and `@ui-sdk/core/layer.css` or `web.css` in every `<style>` block, scoped or not. `no-restricted-imports` in the root `vite.config.ts` lint rules closes the script path, which the ui-sdk skill's own styles page names as the alternative, and the source guard in `packages/lint-config/tests/guards/source-guards.test.ts` covers plain `.css` files such as `src/styles/base.css`. The template rule and the source guard share the exported table `CSS_LAYER_PATTERNS`. Chrome below 99 drops layered rules whole, and those stylesheets carry `:has`, `oklch`, and `light-dark`. Write the rules unlayered; `docs/engineering/ui-sdk-migration.md` owns the decision.

## Toolchain

- `vp run lint:template` runs ESLint over `apps/website/src/**/*.vue`. `vp run ready`, `verify:fast`, CI, and the staged pre-commit check all include it.
- The rules, the Vue parser wiring, and the preset live in `packages/lint-config`. `apps/website/eslint.config.mjs` only supplies `uno.blocklist.json` and the UnoCSS config path.
- ESLint parses `<script setup lang="ts">` with the TypeScript 6 API because typescript-eslint rejects TypeScript 7. `packages/lint-config` pins TypeScript 6 next to the parser so the app keeps TypeScript 7 everywhere else.
- The editor runs Oxlint for scripts and files through the OXC extension, and ESLint for `.vue` templates through `dbaeumer.vscode-eslint` with `eslint.validate: ["vue"]`.

## Gotchas

- The dynamic-class rule reads string literals inside the binding. A class assembled from non-literal values, or in a `.ts` file, still emits no CSS without a failure.
- Variants and `!` are stripped before matching, so `md:!grid` is caught as `grid`.
- The matcher sees the raw utility string. A sub-string pattern can hit a filename inside `bg-[url(lvh.png)]`. Keep the loud false positive unless a tighter boundary still catches arbitrary values.
- The direct cases in `banned-utilities.test.ts` pin the patterns; they do not scan files. Do not add a file scan there. The template rules are the scanner.
