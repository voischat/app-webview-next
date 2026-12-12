# Feature support

`/feature-support` is a query page listing every `get-feature-support` feature key with its current state for the device the page runs on. The root nav (`#/`) carries an unconditional 功能支持 row into it. A native build probes the bridge once; a non-native WebView (DevServer, plain browser, debug-server WebView) runs simulated mode: no request is sent, every catalog key reads 支持, and a banner says so.

## Sub-features

- `feature-nav` opens from the root nav row 功能支持 (always rendered, unlike 测试工具 which only shows when the debug marker is present).
- `feature-banner` renders only in simulated mode: one card above the list whose text starts 当前页面运行在非原生 WebView 中 and mentions 模拟. Native mode renders no banner.
- `feature-list` renders one row per key: the localized label on the first line, the raw protocol key (`close-page`, `navigate-to`, …) in small mono text on the second, and a state word on the right — 支持 (primary color), 不支持 (danger color), or 未知 (secondary color).
- `feature-order` lists the 12 contract keys in catalog order (`close-page`, `get-page-params`, `start-location`, `get-location`, `get-permissions`, `write-clipboard`, `read-clipboard`, `wechat-app-prepay`, `ios-app-prepay`, `open-session`, `get-feature-support`, `navigate-to`), then any extra keys the build answered beyond the catalog, appended in answer order and shown with their raw key as the label.
- `feature-probe` fires one `get-feature-support` request on page mount in native mode, asking for the full 12-key catalog. A failed probe (non-zero `errcode`, missing `data.features`, old build, timeout) leaves every row 未知 and shows no banner.

## How to get to it (user POV)

- Open `#/` and choose the 功能支持 row.
- Deep load `#/feature-support` directly; native deep-links this way.

## Driving it with ego-browser

Preconditions:

- The DevServer is running on the lane port (see the skill README) and doctor.mjs passes.

- **Open the page.** Run `await page.goto("http://localhost:3021/#/feature-support")`. The header title is 功能支持 and the list shows 12 rows. DevServer is a non-native WebView, so every row reads 支持 and the simulated banner sits above the list.
- **Check the banner.** Its text is 当前页面运行在非原生 WebView 中，所有功能按支持模拟，未发送真实桥接请求。 — on DevServer this banner is the correct observation, not a regression.
- **Check the catalog order.** The mono second lines read `close-page`, `get-page-params`, `start-location`, `get-location`, `get-permissions`, `write-clipboard`, `read-clipboard`, `wechat-app-prepay`, `ios-app-prepay`, `open-session`, `get-feature-support`, `navigate-to` in that order.
- **Check for a probe on non-native.** The capture gains no `bridge` event with `"protocol":"get-feature-support"`: simulated mode answers locally.
- **Native build.** On Android 5.1.1+ the banner is absent; the capture gains one `get-feature-support` send whose `data.features` array carries all 12 keys, and the row states follow the answer (`wechat-app-prepay` reads 不支持 on iOS builds, `ios-app-prepay` 不支持 on Android). An extra key outside the 12 appears as its own row below `navigate-to`, labeled with the raw key.
- **Root entry.** Open `#/`: the nav shows 帮助中心, 设备管理, 设置, 功能支持, and (with the debug marker) 测试工具. 功能支持 is unconditional.
- **Proof.** Write `apps/website/.tmp/verify/feature-support/<env>.aria.txt` and `.png`, plus `feature-support.json` holding the single `get-feature-support` bridge event line when a native build answered (no query strings, no credentials).

## Gotchas

- 未知 means the probe never succeeded, not that the build said no; `false` is the only explicit 不支持. On DevServer a row can never read 未知 or 不支持 — if it does, the UA or debug marker detection changed.
- The banner is rendered server-side-free: it appears only when the mode detector answered `simulated` at module load. A missing banner on DevServer means the debug script tag or UA check changed, and every flag-gated UI (发起聊天, navigate-to bridge calls) silently falls back.
- The page makes exactly one bridge request per WebView lifetime (the module caches); reopening the page does not resend. Force a fresh probe only by reloading the WebView.
- The extra-key rows are display-only; no consumer reads them. A build that answers keys the catalog does not know is contract-legal (§3.11), so their presence is an observation, not a finding.
- jsdom page tests pin the state map through the module mock (`featureControl`); they do not exercise real detection. Real non-native detection (UA check plus the debug-script probe) is covered by the unmocked first case in `feature-support.test.ts` and the mode unit tests.
