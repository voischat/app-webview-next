---
name: figma-access
description: 'Connect and troubleshoot TemPad Dev access to the VOIS Figma file and read design frames. Use before Figma-to-code or canvas work, when list_design_sessions shows no session, or when the MCP badge is not Active.'
---

# Figma access

Design file: https://www.figma.com/design/hLC1vCNnZq9bhVay76gJYJ/VoisChat (page "App design"). Access goes through TemPad Dev only; the old `figma-developer-mcp` REST integration is gone.

## Connection

The TemPad Dev browser extension is installed in **ego browser**, not the user's daily Chrome. The Figma tab must be open there with the TemPad panel's **MCP access** enabled and the MCP badge showing **Active**. With several Figma tabs open, the badge marks which file the agent reads. `mcp__tempad_dev__list_design_sessions` confirms the connection (`fileName: "VoisChat"`).

`tempad-dev` in `.pi/mcp.json` runs `scripts/tempad-dev-mcp.mjs`, which self-installs the pinned server into `~/.vois/tools/tempad-mcp` (machine-local, shared across worktrees) on first start, so a new machine or worktree needs no setup step. The pin lives in that script: MCP 0.11.0 requires extension 0.23.x; upgrade both together by editing only the script's `VERSION`. Do not switch to `npx @tempad-dev/mcp@latest`: `npx` fails inside this repo (`package.json` devEngines forces pnpm) and `@latest` drifts from the paired extension. Use `pnpm dlx` for one-off npm packages.

The wrapper warms TemPad's background hub before starting the CLI, because a cold hub outlives a client's initialize timeout and looks like a dead extension; the timer and the reason live in the script. When the bridge still shows no session, toggle the panel's MCP access or reload the Figma tab so the extension reconnects.

## Reading designs

- Locate screens by name with `get_structure`. The page has 500 roots; use `depth` and `remainingNodeIds` pagination.
- Read with `get_code` and `preferredLang: "vue"`. Over-budget screens return a shell plus direct child ids; fetch those individually instead of re-creating the layout.
- Frames carry English screen names (the contacts picker is "Add members" / "Create group (selected member)").
- Asset URLs are temporary loopback secrets; download immediately, never persist them.
- `get_code` emits Tailwind, but this repo bans `gap-*` and `grid` utilities: convert them to `space-*`/flex layouts. The UnoCSS blocklist and `packages/lint-config/tests/guards/banned-utilities.test.ts` enforce that ban. Arbitrary values like `w-[375px]` map 1:1 to UnoCSS.

Implementation work uses the vendored `figma-design-to-code` skill; canvas authoring uses `design-in-figma`.
