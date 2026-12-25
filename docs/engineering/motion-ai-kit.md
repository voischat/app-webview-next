# Motion AI Kit and the Chrome 70 motion floor

## Installed for this project

- `.agents/skills/motion/SKILL.md` is Motion's router skill. `.claude/skills` symlinks `.agents/skills`, so Claude Code loads it.
- `.claude/agents/motion-reviewer.md` is Motion's project reviewer agent for animation performance.
- `.pi/mcp.json` (symlinked as `.mcp.json`) has the hosted `motion` server at `https://mcp.motion.dev`. It needs no API key. The server serves the live Motion docs, examples metadata and animation skills (`motion://skills`, `skill://motion/animate/SKILL.md`, and the rest).
- Upgrade with `npx motion-ai@latest` from the project root and choose Project and Claude Code. `npx motion-ai --plus` switches the same `motion` entry to the Motion+ server (`https://mcp.motion.dev/plus`); Motion+ features require signing in to the server from the agent's MCP menu.
- The skill files come from the `motion-ai` package itself. The hosted server answers anonymous requests, so this checkout used the free tier.

## Chrome 70 floor

Motion's animation guidance and CSS spring generation assume current browsers. This app ships to old Android WebViews: production supports Chrome 70, the measured floor is Chrome 64. Do not ship any of these in app CSS, templates or script-written styles:

- `@starting-style` (Chrome 117)
- CSS `linear()` easing (Chrome 113)
- `transition-behavior` / `allow-discrete` (Chrome 117)
- `animation-timeline`, `animation-composition`, `animation-range-start`, `animation-range-end`, `scroll-timeline-*`, `view-timeline-*`, `timeline-scope`, `view-transition-*` (Chrome 112-117)
- `@property` (Chrome 85)
- independent transform properties `translate`, `scale`, `rotate` (Chrome 104). `translate: none` is an allowed reset.
- `transition: all`

The AI Kit's Motion runtime (`motion`, `motion-v`) is not installed. Use CSS transitions, CSS keyframes on `transform`/`opacity`/`color`, and `element.animate()` (WAAPI, Chrome 36+) where scripted control is needed. Adding an animation runtime needs a Chrome 70 audit first.

The lint guards enforce this: the `vois/no-unsupported-motion` template rule scans Vue style blocks, `starting:` class tokens and inline `style`/`:style` values, and the `lint-config` source guard scans every CSS file. `apps/website/uno.blocklist.json` blocks the UnoCSS utilities that emit the forbidden CSS (`transition-all`, `transition-discrete`, arbitrary `ease-[...linear(...)]`, `[...:all]` transitions, arbitrary `[translate:...]`/`[scale:...]`/`[rotate:...]`, timeline utilities and arbitrary timeline properties). `vp run ready` and CI run them. `vp run verify:legacy` builds for Chrome 70 and drives the real Chromium 70 snapshot.

Style strings assembled in script (`element.style`, `cssText`, runtime-built class names) are not pattern-scanned by the template rule. Review motion written from script by hand against the list above.

## House motion

- Easing tokens live in `apps/website/src/styles/base.css`: `--ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`), `--ease-in-out` (`cubic-bezier(0.77, 0, 0.175, 1)`), `--ease-drawer` (`cubic-bezier(0.32, 0.72, 0, 1)`).
- Timings: press and color feedback 150ms; route, error and preview changes 180-220ms; drawer and sheet enter 320ms with a faster 150-220ms exit; toasts 400ms `ease` (Sonner-style exception).
- Animate `transform`, `opacity`, `color` and `background-color`. Never animate `width`, `height`, `top`, `left`, `margin` or `padding`. Never start an element at `scale(0)`; use `scale(0.9-0.97)` plus `opacity: 0`.
- `prefers-reduced-motion: reduce` keeps opacity and color fades and drops transform movement. Use `motion-reduce:transition-none motion-reduce:active:scale-100` on pressables, and explicit `@media` overrides for keyframes and surfaces.
- The `prefers-reduced-motion` media feature ships in Chrome 74. Chrome 70-73, including the measured Chrome 64 floor, evaluate the media query and `matchMedia` check as false. Reduced-motion support is progressive enhancement; motion must stay usable when it never activates.
- `press` and `press-tint` are the shared UnoCSS shortcuts for press feedback. Prefer them over repeating the transition class list.
- Every animation needs a purpose: feedback, spatial consistency, state indication, or preventing a jarring change. Keyboard-initiated and high-frequency actions do not animate.
