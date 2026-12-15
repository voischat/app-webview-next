# weila-sdk-core (vendored)

Prebuilt dist of the Weila IM core SDK, copied wholesale from
`voischat/work` monorepo at commit `900a0946`, branch
`sdk-enterprise-personal-compat` (local build, 2026-12-13; that branch is not
pushed). `packages/core/dist` is the source of truth for this folder; do not
edit files here — rebuild upstream and re-copy.

Consumed only through the `@vois/weila-sdk-core` alias
(vite resolve alias in `apps/website/vite.config.ts`, tsconfig paths in
`apps/website/tsconfig.json`) which points at `sdk.mjs` with types from
`sdk.d.ts`. `assets/` (opus wasm + wav cues) and `worklets/` stay in the tree
because `weila_init` fetches them via a public path relative to the module;
text chat does not need `worklets/` or `audio/`, but they ship with the dist.

Excluded from lint, formatting, and typecheck roots (see root
`vite.config.ts` ignore patterns and this tsconfig's `exclude`); types are
consumed via `skipLibCheck`.
