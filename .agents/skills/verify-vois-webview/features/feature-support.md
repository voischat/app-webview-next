# Feature support

`/feature-support` is a query page listing the `get-feature-support` catalog keys with their current state for the device the page runs on. The root nav (`#/`) carries an unconditional 功能支持 row into it. A native build probes the bridge once. Simulated mode (non-native UA or debug WebView) fills every catalog key 支持 and shows a banner; when a debug bridge exists (DevServer, debug-server WebView) it also sends the probe once and the app's debug layer answers it with a canned all-true map, so the capture gains one send and one receive. A plain browser page has no bridge and never sends.

## Sub-features

- `feature-nav` opens from the root nav row 功能支持 (always rendered, unlike 测试工具 which only shows when the debug marker is present).
- `feature-banner` shows the mode: a plain non-native page reads 当前页面运行在非原生 WebView 中，所有功能状态为模拟。, the DevServer (debug server, non-native UA) reads 当前页面运行在调试服务器中，功能状态由调试层接管，可在下方逐项模拟。, and the debug server's native WebView reads 当前页面运行在调试服务器注入的原生 WebView 中，功能状态由调试层接管，可在下方逐项模拟。 Native mode without the debug server renders no banner.
- `feature-list` renders one row per key: the localized label on the first line, the raw protocol key in small mono text on the second, and a state word on the right — 支持 (primary color), 不支持 (danger color), or 未知 (secondary color).
- `feature-order` lists the 3 catalog keys in catalog order (`open-session` 打开聊天, `get-feature-support` 功能支持查询, `navigate-to` 原生导航), then any extra keys the build answered beyond the catalog, appended in answer order and shown with their raw key as the label.
- `feature-probe` fires one `get-feature-support` request on page mount in native mode and in simulated mode with a bridge (DevServer, debug-server WebView), asking for the full catalog; only a bridge-less page skips it. A failed probe (non-zero `errcode`, missing `data.features`, old build, timeout) leaves every row 未知 in native mode and falls back to the all-true fill in simulated mode.
- `feature-simulation` (debug-server WebView only, never on a plain DevServer page) adds a 调试模拟 toggle card above the list: off shows 调试模拟已关闭，当前显示原生真实应答；调试采集仍在运行。 and the rows follow the native answer; on shows the probe-filled state plus a per-row override chip row — 跟随 (follow native), 模拟开, 模拟关 — that writes a debug override for that key alone.

## How to get to it (user POV)

- Open `#/` and choose the 功能支持 row.
- Deep load `#/feature-support` directly; native deep-links this way.

## Driving it with ego-browser

Preconditions:

- The DevServer is running on the lane port (see the skill README) and doctor.mjs passes.

- **Open the page.** Run `await page.goto("http://localhost:3021/#/feature-support")`. The header title is 功能支持 and the list shows 3 rows. DevServer runs simulated mode, so every row reads 支持 and the debug-server banner sits above the list.
- **Check the banner.** On the DevServer its text is 当前页面运行在调试服务器中，功能状态由调试层接管，可在下方逐项模拟。 — on DevServer this banner is the correct observation, not a regression.
- **Check the catalog order.** The mono second lines read `open-session`, `get-feature-support`, `navigate-to` in that order, with the localized labels 打开聊天, 功能支持查询, 原生导航 above them.
- **Check for a probe on DevServer.** The capture gains one `bridge` send with `"protocol":"get-feature-support"` whose `data.features` carries the 3 catalog keys, followed by one receive whose answer maps them to `true` (the debug bridge's canned overlay). A plain browser page without the debug bridge gains no `get-feature-support` event.
- **Native build.** On Android 5.1.1+ the banner is absent; the capture gains one `get-feature-support` send whose `data.features` array carries the 3 catalog keys, and the row states follow the answer. An extra key outside the catalog appears as its own row below `navigate-to`, labeled with the raw key.
- **Root entry.** Open `#/`: the nav reads 消息, 帮助中心, 设备管理, 翻译设置, 功能支持, and (with the debug marker) 测试工具. 功能支持 is unconditional; 测试工具 links `#/test-tools`, whose rows are 权限测试 and 测试群会话.
- **Proof.** Write `apps/website/.tmp/verify/feature-support/<env>.aria.txt` and `.png`, plus `feature-support.json` holding the single `get-feature-support` bridge event pair (send plus receive) when a native build or DevServer answered (no query strings, no credentials).

## Gotchas

- 未知 means the probe never succeeded, not that the build said no; `false` is the only explicit 不支持. On DevServer a row can never read 未知 or 不支持 — if it does, the UA or debug marker detection changed. A DevServer capture with a send but a 未知 row means the canned overlay did not run, so the `mirrored()` wrapper or the debug layer changed.
- The 调试模拟 toggle and the per-row override chips render only on the debug server's native WebView (`debugServer && nativeContainer`); a plain DevServer browser page never shows them, and their absence there is correct, not a missing feature.
- The banner is rendered server-side-free: it appears only when the mode detector answered `simulated` at module load. A missing banner on DevServer means the debug script tag or UA check changed, and every flag-gated UI (发起聊天, navigate-to bridge calls) silently falls back.
- The page makes exactly one bridge request per WebView lifetime (the module caches); reopening the page does not resend. Force a fresh probe only by reloading the WebView.
- The extra-key rows are display-only; no consumer reads them. A build that answers keys the catalog does not know is contract-legal (§3.11), so their presence is an observation, not a finding.
- jsdom page tests pin the state map through the module mock (`featureControl`); they do not exercise real detection. Real non-native detection (UA check plus the debug-script probe) is covered by the unmocked first case in `feature-support.test.ts` and the mode unit tests.
