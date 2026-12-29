# Feature support

`/feature-support` is a query page listing every `get-feature-support` feature key with its current state for the WebView the page runs on. The root nav (`#/`) carries an unconditional 功能支持 row into it. The catalog has three keys: `open-session`, `get-feature-support`, and `navigate-to`. A native build probes the bridge once; a non-native page runs simulated mode, filling every catalog key 支持. When the debug layer is present the page also shows debug controls: on a debug-injected native WebView a 调试模拟 switch turns simulation off, and while simulation is on each row gets 跟随 / 模拟开 / 模拟关 override chips.

## Sub-features

- `feature-nav` opens from the root nav row 功能支持 (always rendered, unlike 测试工具 which shows only in dev or under the debug server).
- `feature-banner` renders above the list in simulated mode: on the DevServer `当前页面运行在调试服务器中，功能状态由调试层接管，可在下方逐项模拟。`, inside a debug-injected native WebView `当前页面运行在调试服务器注入的原生 WebView 中，功能状态由调试层接管，可在下方逐项模拟。`, and on a plain non-native page `当前页面运行在非原生 WebView 中，所有功能状态为模拟。`. Native mode without the debug layer renders no banner.
- `feature-list` renders one row per key: the localized label on the first line, the raw protocol key (`open-session`, `get-feature-support`, `navigate-to`) in small mono text on the second, and a state word on the right — 支持 (primary color), 不支持 (danger color), or 未知 (secondary color). Labels read 打开聊天 / 功能支持查询 / 原生导航; both text lines truncate with a `title` tooltip.
- `feature-order` lists the three contract keys in catalog order (`open-session`, `get-feature-support`, `navigate-to`), then any extra keys the build answered beyond the catalog, appended in answer order and shown with their raw key as the label.
- `feature-probe` fires one `get-feature-support` request on page mount asking for the three-key catalog. A failed probe (non-zero `errcode`, missing `data.features`, old build, timeout) leaves every row 未知 in native mode and falls back to the all-true fill in simulated mode.
- `feature-debug-controls` exist only on a debug-injected native WebView (debug server markers plus an Android/iOS container): a 调试模拟 switch (`aria-label="调试模拟"`) that reloads with simulation on or off, and, while simulation is on, per-row chips 跟随 / 模拟开 / 模拟关 (aria-labels 跟随原生真实状态 / 模拟为支持 / 模拟为不支持) that override that row's state; the selected chip reads chip-selected and the others chip-unselected, and rows whose key is outside the catalog carry no chips. Turning simulation off shows the off-note 调试模拟已关闭，当前显示原生真实应答；调试采集仍在运行。 and no chips. The DevServer (debug, not a native container) shows neither the switch nor the chips.

## How to get to it (user POV)

- Open `#/` and choose the 功能支持 row.
- Deep load `#/feature-support` directly; native deep-links this way.

## Driving it with ego-browser

Preconditions:

- The DevServer is running on the lane port (see the skill README) and doctor.mjs passes.

- **Open the page.** Run `await page.goto("http://localhost:3021/#/feature-support")`. The header title is 功能支持 and the list shows three rows: 打开聊天 / `open-session`, 功能支持查询 / `get-feature-support`, 原生导航 / `navigate-to`. DevServer runs simulated mode, so every row reads 支持.
- **Check the banner.** Above the list sits the debugging banner 当前页面运行在调试服务器中，功能状态由调试层接管，可在下方逐项模拟。 — on DevServer this banner is the correct observation, not a regression. No 调试模拟 switch and no override chips appear on DevServer.
- **Check the catalog order.** The mono second lines read `open-session`, `get-feature-support`, `navigate-to` in that order.
- **Check the probe on DevServer.** The capture gains one `bridge` send with `"protocol":"get-feature-support"` whose `data.features` carries all three keys, followed by one receive from the debug layer (which adds `data.features` all `true`). A plain browser page without the debug bridge gains no `get-feature-support` event.
- **Native build.** On Android 5.1.1+ or iOS the banner is absent on a plain native build (no debug injection); a debug-injected native WebView (simulation on, the default) shows the `debugNativeBanner` text instead, and only after switching 调试模拟 off does it show the off-note with no banner. The capture gains one `get-feature-support` send whose `data.features` array carries the three keys, and the row states follow the answer. On a debug-injected native WebView, the 调试模拟 switch and the per-row 跟随 / 模拟开 / 模拟关 chips appear; toggling 调试模拟 off reloads into the native answers with the off-note card. An extra key outside the catalog appears as its own row below `navigate-to`, labeled with the raw key.
- **Root entry.** Open `#/`: the nav shows 消息, 帮助中心, 设备管理, 翻译设置, 功能支持, and (in dev or under the debug server) 测试工具. 功能支持 is unconditional.
- **Proof.** Write `apps/website/.tmp/verify/feature-support/<env>.aria.txt` and `.png`, plus `feature-support.json` holding the single `get-feature-support` bridge event pair (send plus receive) when a native build or DevServer answered (no query strings, no credentials).

## Gotchas

- 未知 means the probe never succeeded, not that the build said no; `false` is the only explicit 不支持. On a plain DevServer (no native container) a row can never read 未知 — if it does, the UA or debug marker detection changed. A 不支持 row on a DevServer is usually a simulation input, not a detector regression: the debug layer merges stored `vois-feature-overrides` and any `sim-features` URL parameter into every simulated answer, and a key the answer omits falls back to 不支持. On a debug-injected native WebView a row reading 不支持 can be a 模拟关 override rather than the native answer.
- URL simulation keys on the debug layer: `sim-open-session` (`unsupported` / `fail`), `sim-navigate` (`fail` / `success`; anything else or absent → `unsupported`), `sim-features` (e.g. `open-session:0,navigate-to:1`), `sim-location`, `sim-noloc`, `sim-permissions`. Since 2026-12-28 `navigate-to` is scripted by default to the `Unsupported type: navigate-to` envelope, so on the DevServer a 导航到 TA click sends the bridge `navigate-to` call, gets that answer, and opens the in-app AMap iframe overlay; `sim-navigate=success` answers `errcode 0` (no overlay), `sim-navigate=fail` answers `navigation unavailable` (overlay). The `/feature-support` rows are unaffected (they come from `get-feature-support` plus overrides). (Note: `docs/engineering/bridge-feature-support-and-navigation.md` still says the debug bridge answers `navigate-to` with `0` — that doc predates this default.)
- A debug override persists in localStorage (`vois-feature-overrides`); return the chip to 跟随 to see the native answer again.
- The banner is rendered only when the mode detector answered simulated at module load. A missing banner on DevServer means the debug script tag or UA check changed, and every flag-gated UI (发起聊天, navigate-to bridge calls) silently falls back — the navigate-to fallback is the in-app AMap iframe overlay (`device-location.md`).
- The page makes exactly one bridge request per WebView lifetime (the module caches); reopening the page does not resend. Force a fresh probe only by reloading the WebView.
- The extra-key rows are display-only; no consumer reads them. A build that answers keys the catalog does not know is contract-legal (§3.11), so their presence is an observation, not a finding.
- jsdom page tests pin the state map through the module mock (`featureControl`); they do not exercise real detection. Real non-native detection (UA check plus the debug-script probe) is covered by the unmocked first case in `feature-support.test.ts` and the mode unit tests.
- 测试工具 shows on `#/` when `import.meta.env.DEV || isWebviewDebug()` (the same gate as 添加账号); in production the row is absent, though `#/test-tools` itself is unguarded.
