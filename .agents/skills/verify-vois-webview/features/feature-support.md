# Feature support

`/feature-support` is a query page listing every `get-feature-support` feature key with its current state for the device the page runs on. The root nav (`#/`) carries an unconditional 功能支持 row into it. A native build probes the bridge once. The mode follows the UA only: a non-native UA (desktop DevServer) enters simulated mode, filling every catalog key 支持 and showing a banner; when a debug bridge exists it also sends the probe once and the app's debug layer answers it with a canned all-true map, so the capture gains one send and one receive. An Android / iOS UA stays native even when the debug server injected its client, so a debug-served native WebView shows no banner and probes through the mirrored real bridge. A plain browser page has no bridge and never sends.

## Sub-features

- `feature-nav` opens from the root nav row 功能支持 (always rendered, unlike 测试工具 which only shows when the debug marker is present).
- `feature-banner` renders only in simulated mode, which is a non-native UA such as the desktop DevServer: one card above the list whose text starts 当前页面运行在非原生 WebView 中 and mentions 模拟. A native UA renders no banner, including when the debug server serves the page.
- `feature-list` renders one row per key: the localized label on the first line, the raw protocol key (`close-page`, `navigate-to`, …) in small mono text on the second, and a state word on the right — 支持 (primary color), 不支持 (danger color), or 未知 (secondary color).
- `feature-order` lists the 12 contract keys in catalog order (`close-page`, `get-page-params`, `start-location`, `get-location`, `get-permissions`, `write-clipboard`, `read-clipboard`, `wechat-app-prepay`, `ios-app-prepay`, `open-session`, `get-feature-support`, `navigate-to`), then any extra keys the build answered beyond the catalog, appended in answer order and shown with their raw key as the label.
- `feature-probe` fires one `get-feature-support` request on page mount in native mode and in simulated mode with a bridge (DevServer), asking for the full 12-key catalog; only a bridge-less page skips it. A failed probe (non-zero `errcode`, missing `data.features`, old build, timeout) leaves every row 未知 in native mode and falls back to the all-true fill in simulated mode.

## How to get to it (user POV)

- Open `#/` and choose the 功能支持 row.
- Deep load `#/feature-support` directly; native deep-links this way.

## Driving it with ego-browser

Preconditions:

- The DevServer is running on the lane port (see the skill README) and doctor.mjs passes.

- **Open the page.** Run `await page.goto("http://localhost:3021/#/feature-support")`. The header title is 功能支持 and the list shows 12 rows. A desktop DevServer runs simulated mode, so every row reads 支持 and the simulated banner sits above the list.
- **Check the banner.** Its text is 当前页面运行在非原生 WebView 中，所有功能状态为模拟。 — on the desktop DevServer this banner is the correct observation, not a regression.
- **Check the catalog order.** The mono second lines read `close-page`, `get-page-params`, `start-location`, `get-location`, `get-permissions`, `write-clipboard`, `read-clipboard`, `wechat-app-prepay`, `ios-app-prepay`, `open-session`, `get-feature-support`, `navigate-to` in that order.
- **Check for a probe on DevServer.** The capture gains one `bridge` send with `"protocol":"get-feature-support"` whose `data.features` carries all 12 keys, followed by one receive whose `data.features` maps all 12 keys to `true` (the debug bridge's `{errcode:0,data:{}}` with the app's canned overlay). A plain browser page without the debug bridge gains no `get-feature-support` event.
- **Native build.** On Android 5.1.1+ the banner is absent; the capture gains one `get-feature-support` send whose `data.features` array carries all 12 keys, and the row states follow the answer (`wechat-app-prepay` reads 不支持 on iOS builds, `ios-app-prepay` 不支持 on Android). A debug-served native WebView (Android DebugActivity, iOS debug entry) follows the same native-mode rules: no banner, probe through the mirrored real bridge. An extra key outside the 12 appears as its own row below `navigate-to`, labeled with the raw key.
- **Root entry.** Open `#/`: the nav shows 帮助中心, 设备管理, 设置, 功能支持, and (with the debug marker) 测试工具. 功能支持 is unconditional.
- **Proof.** Write `apps/website/.tmp/verify/feature-support/<env>.aria.txt` and `.png`, plus `feature-support.json` holding the single `get-feature-support` bridge event pair (send plus receive) when a native build or DevServer answered (no query strings, no credentials).

## Gotchas

- 未知 means the probe never succeeded, not that the build said no; `false` is the only explicit 不支持. On a desktop DevServer a row can never read 未知 or 不支持 — if it does, the UA detection changed. A DevServer capture with a send but a 未知 row means the canned overlay did not run, so the `mirrored()` wrapper or the debug layer changed.
- The banner is rendered in-page: it appears only when the UA check answered `simulated` at module load. A missing banner on a desktop DevServer means the UA check changed, and every flag-gated UI (发起聊天, navigate-to bridge calls) silently falls back.
- The page makes exactly one bridge request per WebView lifetime (the module caches); reopening the page does not resend. Force a fresh probe only by reloading the WebView.
- The extra-key rows are display-only; no consumer reads them. A build that answers keys the catalog does not know is contract-legal (§3.11), so their presence is an observation, not a finding.
- jsdom page tests pin the state map through the module mock (`featureControl`); they do not exercise real detection. Real mode detection (the UA check) is covered by the unmocked first case in `feature-support.test.ts` and the mode unit tests; the unit suite also pins that the debug marker no longer flips a native UA to simulated.
