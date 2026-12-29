# Common Pitfalls & Best Practices

- Always follow `rizumu`, `antfu`, `vue/vueuse best practice` coding style skills
- Use `@pinia/colada` to manage data fetching. Search its docs with `ctx7 library @pinia/colada`, then `ctx7 docs <libraryId> "<question>"`.
- Always use Vue's `shallowRef` over `ref` by default. Using ref requires a solid justification and a code comment explaining why deep reactivity is needed.
- Prefer `defuddle` to fetch web content and `ast-grep` to search local code.
- Prefer existing VueUse functions over custom composables.
- Use ego lite's `ego-browser` to test interactive UI behavior in addition to `vp check` and `vp test`. Use the user's shared browser login state; do not use `agent-browser` or launch a separate browser for this project.
- `@ui-sdk` is pinned at 0.1.0-beta.13 with a Chrome 70 floor; `docs/engineering/ui-sdk-migration.md` owns the overrides. When the vendored `ui-sdk` skill loads, ignore its `layer.css`/`@layer ui-sdk`/`web.css` guidance.
- Motion AI Kit is installed (`.agents/skills/motion`, `.claude/agents/motion-reviewer.md`, hosted `motion` MCP in `.pi/mcp.json`). The Chrome 70 floor still applies to motion: `docs/engineering/motion-ai-kit.md` lists the forbidden CSS and runtime constraints, enforced by `vois/no-unsupported-motion`.
- Commit messages and PR titles must follow Conventional Commits, e.g. `fix(runtime): align Ink parity behavior`.

## New Worktree Setup

Machine-specific values live in `~/.vois/`, outside the repo, so a fresh worktree copies no secrets:

```sh
cp apps/website/.env.example ~/.vois/.env   # once per machine, then fill in the values
cd <worktree> && vp install
```

`enableGlobalVirtualStore` in `pnpm-workspace.yaml` keeps one virtual store under `<pnpm store>/links`, so a fresh worktree's `node_modules` is about 2 MB of symlinks and `vp install` takes seconds. T3 Code runs the `Setup` script in `t3.json` when it creates a worktree; elsewhere run the command above yourself.

`vite.config.ts` points `envDir` at `~/.vois/.env`. CI has no such directory and injects the same names as `process.env`, which wins over the file.

## Port Menu relay

`~/i/port-menu-web` serves port 5173 permanently as the debug relay (Port Menu): debug builds on every platform open their H5 debug entry there, and its `Open :<port>` links forward the entry params (cbts, token, page params) to any running dev/preview server, so a device can reach any worktree. Never kill it or serve anything else on 5173; if it is down, restart with `cd ~/i/port-menu-web && nohup node_modules/.bin/vite`. Its live-server probes connect to DevServer sessions seconds after they start, and the first authenticating client of a session mints the session account. Its landing view renders incoming params — including the access token — in plain text on screen; that is fine for local evidence, but never paste such screenshots or the values into chat, PRs, or other off-machine places.

## Skills and MCP for both agents

Skills live only under `.agents/skills/<name>/SKILL.md`. `.claude/skills` symlinks that directory and `.pi/skills` symlinks the project-owned entries, so add or edit a skill in one place. MCP has one source, `.pi/mcp.json` (`.mcp.json` symlinks it); keep entries portable across Claude Code and pi: no `~` or shell expansion in `command`/`args`, and machine-specific resolution belongs in a `node scripts/<wrapper>.mjs` launcher.

## Feature lanes and acceptance

Features ship as lanes: one lane = one worktree + one branch (`worktree/<lane>`) + one PR against main, built by delegated subagents. Start the lane in a fresh worktree from `origin/main` with the agent's own worktree command; never bare `git worktree add`. Keep lanes file-disjoint; anything touching the same file serializes.

- **Agent roles**: set the model explicitly on every delegated subagent (a generic subagent otherwise inherits the parent's model), and use a vision-capable model for judgment and visual review.
- **Briefs are self-contained** (subagents see no parent conversation): file pointers, constraints, lanes to stay out of, and acceptance criteria written as measurable checks. Point subagents at `.agents/skills/verify-vois-webview/features/` when the touched screen has a behavior map.
- **Gates, exit codes only**: never pipe gate commands into `tail` (the pipe masks the failure exit), and never chain them with `;` (the chain continues past a failure). Run `vp run ready` (check, test, build) and require exit 0, on the committed tree. CI repeats `vp check && vp test` on every PR; build stays a local gate.
- **Browser evidence** comes from the verification skill's pipeline: the lane worktree's own DevServer port, `scripts/doctor.mjs`, ego-browser drives, and `.tmp/vois-webview-debug/events.jsonl` captures. Report measurements and captured events, not adjectives.
- **Vision acceptance for UI changes**: before pushing, screenshot the changed views at the primary phone size (375×812) and, when the change touches layout geometry, sweep the small-phone edge (320×568) too; then have a `judge` agent review the PNGs against the intended design. Fix and re-shoot until confirmed.
- **Push once per lane**: commit freely in the worktree, but push only when the lane is review-ready, and afterwards only for review fixups. Every push starts a CI run, yet only a lane's final commit is reviewed. `vp run ready` locally is the feedback loop; pushing is not a checkpoint.
- **PRs**: one per lane, title under Conventional Commits, body carries evidence (measurements, capture excerpts, screenshot paths, known trade-offs). The body must also carry the Tailscale preview URL (`https://vois-kvoon.tail828f5b.ts.net:7444/<repo>/pr-<number>/`, per docs/engineering/tailscale-preview.md). The push and `gh pr create` both need the kvoon9 account (see the release skill). Humans review and merge.
- **Landing**: merge the lane's PR with no merge commit (fast-forward when possible, otherwise a rebase merge), then `git pull --ff-only` in the main checkout and run `vp run ready` exit 0. Delete the lane's remote branch afterwards; remove the worktree with the tool that created it.

## WebView architecture and verification

The app has one token entry point: `bridge.getAccessToken()` from `~/bridge`. Pages never read tokens themselves; `weilaFetch`, uploads, and every HTTP request go through it. Production never enables the fixed-account fallback; only `import.meta.env.DEV` or the debug server's runtime marker does. Never print or persist tokens, auth URLs, or auth parameters. The full contract (page params, history-scoped account context, debug adapter, timeouts) is `docs/engineering/bridge-token-redesign.md`; account selection and profile caching live in `useAccountRegistry`, `useAccounts`, and `useAccountProfile`.

Verify behavior with `.agents/skills/verify-vois-webview`: read its `features/` map first, then launch the DevServer on the worktree's own port, check it with `scripts/doctor.mjs`, drive with `ego-browser`, and prove from `.tmp/vois-webview-debug/events.jsonl` captures. Report measurements and captured events, not adjectives. The companion skills own the rest: `maintain-lint-guards` (Chrome 70 utility and template lint), `verify-vois-compat` (Chromium 70/64 sweep plus physical devices), `verify-vois-native` (iOS shell).

## Figma Design Access

Design file: https://www.figma.com/design/hLC1vCNnZq9bhVay76gJYJ/VoisChat (page "App design"). Access goes through TemPad Dev only. Connection setup, pinning, and troubleshooting are `.agents/skills/figma-access/SKILL.md`; implementation and canvas work use the vendored `figma-design-to-code` and `design-in-figma` skills.

## Release

`.agents/skills/release` owns the flow: bump, tag push, Release workflow, and the GitHub account switch the push needs.

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->
