---
name: verify-vois-compat
description: 'Run the three-layer compatibility suite for the VOIS WebView app: fast checks, a real desktop Chromium sweep at the Chrome 70 support target, and physical iOS/Android device runs. Use when changing the build target, polyfills, legacy syntax, or when a release needs the old-engine floor proven.'
---

# Verify VOIS compatibility

The app ships to old Android WebViews, so compatibility is proven in three layers. Each layer answers a different question, and a pass in one is not a pass in another. What each layer has actually proven, and the open gaps, live in `docs/verification-coverage.md` — update it when a sweep changes a status.

| Layer | Entry point            | Engine                        | Bridge                    | Evidence                                           |
| ----- | ---------------------- | ----------------------------- | ------------------------- | -------------------------------------------------- |
| L1    | `vp run verify:fast`   | Node (no DOM)                 | real seams / fakes        | none, CI repeats it on every PR                    |
| L2    | `vp run verify:legacy` | desktop Chromium 70           | debug server, fake bridge | `apps/website/.tmp/verify/compat/legacy/<target>/` |
| L3    | `vp run verify:device` | real iPhone / Android WebView | real native bridge        | `apps/website/.tmp/verify/compat/device/`          |

Boundaries, stated once so nobody overclaims:

- Run all three `vp run verify:*` commands from the **workspace root**. From `apps/website` the task names do not resolve (observed 2026-12-14: `Task "verify:fast" not found`).

- Production supports **Chrome 70**. `apps/website/vite.config.ts` defaults to `chrome 70`; `VOIS_CHROME_TARGET` exists only to re-measure the floor.
- The measured floor is **Chrome 64**. The optional `--target 64` sweep is the lower bound.
- **63 is known-blocked** by the `\p{Emoji}` regex in `polyfills-legacy`, which the 63 engine cannot parse. Do not claim 63.
- L2 is a real rendering engine plus the debug server's fake bridge. It proves the bundle, not native.
- L3 is a real engine plus the real native bridge. It is the only layer that can prove `get-page-params`, `close-page`, permissions, location, and payment.
- CI runs L1 only. L2 and L3 are run locally before a release or when the target, polyfills, or legacy syntax change.

## L1 fast

```sh
vp run verify:fast
```

This is `vp check && vp test`. `vp check` owns format, lint, and type checking; `vp test` owns the unit and model tests. Exit status is the gate, never tail output through a pipe.

The model-shaped tests from PR #24 are the reference for what belongs here. They assert observable contracts, not internals: `apps/website/src/bridge/contract-matrix.test.ts` walks protocol against reply shape (success, native error, unknown action, invalid JSON, timeout), `apps/website/src/api/device.test.ts` pins the API surface, and composables such as `usePageBack`, `usePageParams`, `useAccountId`, and `useNavigationContext` have their own contract tests. Add a cell to the matrix rather than a bespoke mock when a bridge behavior changes.

Before deciding a behavior is covered, read `.agents/skills/verify-vois-webview/features/README.md`. L1 cannot see a click, a route, a real `/v2` response, or a bridge handshake, so those move to L2 or the feature skill.

## L2 legacy sweep

```sh
vp run --no-cache verify:legacy                  # builds for chrome 70, sweeps it
vp run --no-cache verify:legacy -- --target 64   # measured floor, optional experiment
vp run --no-cache verify:legacy -- --skip-build  # reuse the existing dist
vp run --no-cache verify:legacy -- --reuse-preview
```

`--no-cache` is required on arm64 macOS. Vite Task's file-access tracer injects an arm64 `fspy` dylib, and the cached Chromium 70 snapshot is x86_64, so a traced run kills the browser before it starts. The script detects that combination and exits 2 with the command to rerun. The flag also keeps a verification gate from replaying a stale success. On an Intel host or where the tracer is inactive, `vp run verify:legacy` reaches the same script.

The script runs these steps and fails on the first unmet one.

1. Build `apps/website` with `VOIS_CHROME_TARGET=chrome <target>` through `vp run --no-cache website#build`. `tsc` runs first, and the no-cache run stops a cached build from replaying across targets.
2. Read the built `dist/index.html` entry scripts and assert their chunks contain no `??` or `?.`. Vite+ leaves JS syntax alone, so the `vois-downlevel-chunks` plugin in `apps/website/vite.config.ts` is what makes this pass.
3. Resolve desktop Chromium for the target. The cache is `~/.vois/tools/chrome-sweep/browsers/<major>` and is reused without network; set `CHROME_SWEEP_ROOT` to move it. A cold cache downloads a macOS x64 Chromium snapshot from `chromium-browser-snapshots` and unzips it under that path.
4. Reuse a debug preview already answering on `http://127.0.0.1:8081`, or start `vp preview --host --port 8081 --debug` from `apps/website` and wait for `/__debug/status`. Production artifact, so `preview:production` behavior is what is tested.
5. Drive `http://127.0.0.1:8081/?capture=bridge#/devices` over CDP with `--lang=zh-CN`, a 375x812 viewport at DPR 2, and `WAIT_MS` (default 30000) as the deadline. The wait polls, so a fast render finishes early.
6. Read the bridge capture after the page settles and record its count, protocol/direction summary, and timeline in `results.json`.
7. Capture `results.json`, `run.json`, `<target>.png`, `<target>.chrome.log`, and `preview.log` under `apps/website/.tmp/verify/compat/legacy/<target>/`.

The data-row predicate is `wl\d{6,}|CF03|电量|Battery` over the rendered body text. It is intentionally stricter than "the app mounted": it only matches when a device row or its battery reading exists.

### Capture mode

L2 selects the bridge capture with `?capture=bridge`. That client parses on Chrome 70 and records only `bridge` events plus one `lifecycle` load marker, and it still logs `🟢 WebView debug connected`. The query is read in the page, so the injected script tag stays exactly `/__debug/client.js`; a page without the query runs the plugin's full client unchanged, and that full capture remains the default for web and native proof.

Console and network evidence for L2 comes from CDP, which the sweep already enables: `Runtime.exceptionThrown` / `Log.entryAdded` for errors and `Network.responseReceived` / `Network.loadingFailed` for requests. Lifecycle is the sweep's own navigation and poll. A `/__debug/client.js` exception is now an app failure instead of filtered harness noise. `checks.bridgeMode` proves the page took the bridge branch (`window.__voisDebugCapture`), and `checks.bridgeCaptured` proves the capture received at least one bridge event after navigation.

### Acceptance predicates

A row passes only when all of these are true, and the script records each one in `checks`:

- `uaMatches` reports `Chrome/<target>.`.
- `appRoot` finds `#app`.
- `noErrorPage` is true, meaning the body does not contain `出了点问题`.
- `debugClient` finds the injected `/__debug/client.js` script tag.
- `bridgeMode` is true, meaning the page selected the bridge capture.
- `bridgeCaptured` is true, meaning at least one bridge event arrived after navigation.
- `dataRow` matches the strong predicate above.
- `noAppExceptions` and `noAppAssetFailures` are true. Asset 404s on the app origin are failures; `net::ERR_ABORTED` and favicon misses are not.
- `headingVisible`, `listRows > 0`, and `buttons > 0`.
- `noHorizontalOverflow` is true at 375x812.

Overlap is not measurable from the DOM, so inspect `<target>.png` after a pass. When a change touches layout geometry, also capture the 320x568 edge as the repo's vision rule says; the sweep itself is fixed at 375x812.

## L3 physical device

```sh
vp run verify:device           # doctor + runbook, exits 1 when no debug server answers
vp run verify:device -- --json
```

The script is a doctor and checklist, not a phone driver. It probes `/__debug/status` on the default ports plus every worktree port discovered from the diag mirror store, summarizes `apps/website/.tmp/vois-webview-debug/events.jsonl` by event type, bridge protocol, and per-client `clientId`, reports non-zero `errcode`s with their protocol, and prints both runbooks. Actual driving stays with the agent through the existing channels.

### iOS

Use `.agents/skills/verify-vois-native/SKILL.md` as the authority. The short path:

```sh
idevice_id -l
idevicedevmodectl list
ios_webkit_debug_proxy -u <UDID>
curl -s http://127.0.0.1:9222/json/list
node .agents/skills/verify-vois-native/scripts/eval-ios.mjs 'location.hash = "#/devices"'
node .agents/skills/verify-vois-native/scripts/send-ios.mjs Page.snapshotRect \
  '{"x":0,"y":0,"width":414,"height":812,"coordinateSystem":"Viewport"}' \
  --out apps/website/.tmp/verify/compat/device/ios/device-list.png
```

The debug entry opens the Port Menu relay (`http://<mac-ip>:5173`); forward to this worktree's server with its `Open :<port>` link and append `?capture=bridge` for this layer. Read H5 content through the inspector, not the accessibility tree. In bridge mode the capture holds bridge events and one load marker, so enable the inspector's `Network` domain for request and response evidence. Judge bridge replies by `errcode`.

### Android

The flow depends on the device's Android version: AndroMeld only connects Android 12+ phones, so Android 11 and below debug through adb + CDP. `docs/verification-coverage.md` tracks what is proven per layer; the older `docs/device-management-*.md` records are dated snapshots whose AndroMeld-only Android notes are superseded by this section. Writes (unbind, fence, reminder) only on a sacrificial test device, and restore it afterwards. Native location, permission prompts, and payment need the real app; the DevServer has debug stubs only.

**Android 12+ (AndroMeld):**

1. `phone_connect` with the task name, then `phone_launch VoiChat`.
2. Drive 设备 tab, then a device row, then detail with `phone_observe` and `phone_tap`. The element tree's frame divided by `1.9216` equals CSS px.
3. Open the debug page with `?capture=bridge`. Read `apps/website/.tmp/vois-webview-debug/events.jsonl` for bridge events; network and console come from the inspector/CDP. Judge bridge replies by `errcode`, not HTTP status.

**Android 11 and below (adb + CDP, proven on Mate 20 Pro / Android 10 / Huawei WebView 92, and on MI 8 / Android 10 / WebView Chrome 83):**

1. Authorize USB debugging on the phone (`adb devices` shows `unauthorized` until the user accepts the prompt). Since app 5.1.0 the `webview_devtools_remote` socket exists on **production release builds too** (observed 2026-12-15: MI 8, no DEBUGGABLE flag, socket present) — the earlier "must be a debug build" rule described 5.0.x. Probe `/proc/net/unix` before concluding a build cannot be inspected; for production evidence use `prod-webview-capture.mjs` (Network/console) instead of the debug capture client.
2. The app's debug entry (个人 → 调试 → web debug) opens `http://<mac-ip>:5173`, which is **Port Menu** — the user's relay page, always running, not a conflict. Port Menu lists every live dev/preview server and offers `Open :<port>` links that carry the entry params (cbts, token, page params) to any worktree URL. Each worktree runs its own server port (3021 = main checkout; this worktree used 3022): `cd apps/website && vp dev --host --port 3022`. Check the Mac IP with `ipconfig getifaddr en0` — it changes.
3. Open the entry in the app: 个人 → 调试 → web debug. `VoisWebActivity` is not exported, so `am start` from adb is denied; navigation goes through the app UI. The relay lands on the H5 home (`#/`); 设备管理 opens `#/devices`. An already-open page whose `--list` origin is this worktree can be reused instead of walking the entry again. The entry URL carries the native page params (observed set varies by entry and build: `cbts`, `wxpay-appid`, `pkg-name`, `device-type`, `theme`, `access-token`, `lang`, `pay-method`, sometimes `login-id`).
4. Attach CDP: `adb shell cat /proc/net/unix | grep webview_devtools_remote` finds the socket, then `node .agents/skills/verify-vois-compat/scripts/eval-android.mjs --list` forwards it and lists page targets. Drive with `node …/eval-android.mjs '<expression>'`; screenshots come from `adb exec-out screencap -p` (eval-android's `--trace` wakes the screen first). A sleeping screen yields a ~9KB black PNG and a locked screen yields the lockscreen, silently invalidating evidence; unlock with a swipe and re-read `window.__voisDebugClientId` afterwards — unlocking can reload the page and rotate the clientId.
5. Read `apps/website/.tmp/vois-webview-debug/events.jsonl` for bridge/network/console events (the connected client logs `🟢 WebView debug connected` into logcat). Judge bridge replies by `errcode`. Identical bridge receives coalesce for 30s (`RECEIVE_REPEAT_COALESCE_MS` in `useWebviewBridge.ts`), so right after a navigation the structured receive appears up to 30s late as one `repeatCount` row — the console copy of the reply answers immediately; do not read the gap as a missing reply. Also: the FIRST visit to a not-yet-cached lazy route can trigger a Vite dependency re-optimization, which reloads the page and rotates the `clientId` — after any first-visit navigation, re-read `window.__voisDebugClientId` and attribute events by the new id, or you will conclude the page rendered without producing capture events.
6. **Never screenshot or uiautomator-dump the Port Menu page**: it renders the incoming `access-token` in plain text. Take evidence only after the relay lands on the worktree server. To drive the relay without screenshots, click the anchor in-page over CDP: enumerate first with `eval-android.mjs '[...document.querySelectorAll("a")].map(a => a.protocol + "//" + a.host + a.pathname)'` (origin+path only, no token; a bare `href.split("#")` keeps the query and can leak it in history-forward mode), then `eval-android.mjs 'document.querySelector("a[href*=':3022']").click()'`; resume screenshots once the relay lands on the worktree server.
7. Web-debug entries run simulated feature mode by default (`vois-feature-simulation` on), so feature probes answer all-true even on the phone; the native reply still lands in the capture — VoiChat 5.1.1 answers `get-feature-support` with `errcode -1`. The `/feature-support` page's 调试模拟 switch (`localStorage vois-feature-simulation=off`) reveals the native truth.
8. Cleaner exit than BACK walks: `adb shell am force-stop com.voistech.chat` then `am start -n com.voistech.chat/.ui.activity.FirstActivity`; a cold start may show a promo splash with 跳过 top-right — dismiss it before navigating. `--list` shows origin+path only, so read the route with one more eval (`location.hash.split('?')[0]`) before trusting a reused page. After any BACK flow, confirm the foreground with `eval-android.mjs --list` before screenshotting: BACK past the entry hash surfaces Port Menu with the token on screen. Never print `location.hash` or `location.search` raw — entry hashes carry credentials; print the route segment (`hash.split('?')[0]`). Leaving the WebView: BACK pops the H5 hash history before the activity closes; `eval-android.mjs 'history.length'` counts the pops, so blind back-presses look like a loop but are not. Form input on the adb path: focus with `input tap`, type with `adb shell input text` (segment long text) — synthetic value-setter + input events read as false negatives (observed: the 60-char cap counter stayed 0/60). When a field is focused, the first BACK goes to the soft keyboard.
8a. Bench hygiene, both observed 2026-12-15: a sleeping screen silently invalidates evidence (a11y snapshots come back empty and the webview activity can be closed) — set `adb shell svc power stayon usb` for the session and revert afterwards. agent-device's webview a11y bounds go stale after scrolls (presses aim at pre-scroll coordinates and no-op); re-aim through CDP: `getBoundingClientRect` center × `devicePixelRatio` (2.75 on MI 8) gives reliable physical coordinates.
9. Map journeys (`/location`, `/track`, `/fence`): `track-get` fires only on `#/devices/<id>/track` — the location page sends `track-get-mode` + `geofence-get`; `/track` opens with the 选择日期 panel already open, so close it before screenshot-judging the map; the fence button opens the add-fence WRITE dialog, so read-only fence verification is the `geofence-get` errcode only. Real-native wins to expect on device: `get-permissions`, `start-location`, `get-location` answer `errcode 0` with live GCJ-02 coordinates.

- **The debug session's account follows the server session, not the phone's token.** The first authenticating client of a DevServer session mints the account (Port Menu probes every live server seconds after it starts, so a freshly started worktree server usually runs as the debug-mint account 疯狂星期五/12679166). Observed 2026-12-14: the same phone entry ran as 小喇 (16 devices) on a session it opened first, and as 疯狂星期五 (1 device) on a session Port Menu had already probed. For account-sensitive device verification, start the server so the phone is the first client, or switch the account from the H5 home's account list.
- **Events from several devices share one events.jsonl.** Since 2026-12-14 every event carries a `clientId` (one per page session, also on `window.__voisDebugClientId`); group by it, and the device doctor prints a per-client summary with the UA. Events captured before that date have no id — attribute those by URL host or the `client` event's UA.

L3 accepts the same UI predicates as L2. The proof additionally requires **UI and capture agreement**: the rendered device name or account must match the `responseBody` of the call that fed it, or a bridge reply's `data` when the bridge supplied it. The MCP `agreement` tool checks a bridge reply or a captured network body and redacts credentials first; in bridge mode, where network lives in the inspector, compare the inspector's response with the screen. A screenshot alone is not proof. On the adb path the capture records `network` bodies itself, so compare `events.jsonl` rows against the screen (proven 2026-12-14: `wl301010220087 M1 battery 40` on screen and in `manager-get-all-device`). In `?capture=bridge` mode the capture records no network events — device-row agreement needs the full client (no capture query); reserve bridge mode for handshake assertions (`get-page-params`, `open-session`, `close-page`, feature-support).

## Evidence

Everything lands under `apps/website/.tmp/verify/compat/`, which is gitignored and machine-local. The legacy script stops the preview it started, never a reused one, and leaves the artifacts in place.

```text
apps/website/.tmp/verify/compat/
  legacy/70/results.json        # the row, checks, exceptions, network failures, bridge timeline, notes
  legacy/70/run.json            # build target, preview identity, syntax check, browser
  legacy/70/70.png              # 375x812 screenshot
  legacy/70/70.chrome.log       # browser stderr
  legacy/70/preview.log         # only when this run started the preview
  device/ios/…                  # screenshots and captures from verify-vois-native
  device/android/…              # screenshots and captures from the AndroMeld drive
```

`results.json` stores portable paths. On L3 runs, evidence goes under `apps/website/.tmp/verify/compat/device/<platform>/` even when a feature file's Proof step names a `.tmp/verify/<feature-id>` path; the L3 rule wins. Local capture and evidence files may contain debug tokens — that is fine and redaction is not a goal; never copy `token`, `sign`, `appid`, `access-token`, or whole response bodies into anything that leaves the machine (PRs, chat, docs, external services).

## Cleanup

- The legacy script stops its own preview process group and browser. A reused preview is left alone.
- L3 stops only the proxy or app instance this run started. Never `pkill -f vite`.
- Keep `apps/website/.tmp/verify/**`. Cleanup removes processes and scratch state, never the proof.

## Helpers

| Helper                     | Invocation                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------- |
| Fast layer                 | `vp run verify:fast`                                                                |
| Legacy sweep               | `vp run --no-cache verify:legacy [-- --target 64] [--skip-build] [--reuse-preview]` |
| Device doctor and runbook  | `vp run verify:device [-- --json] [--port 3021]`                                    |
| Sweep only                 | `node .agents/skills/verify-vois-compat/scripts/sweep.mjs --milestones 70`              |
| Resolve/download a browser | `node .agents/skills/verify-vois-compat/scripts/resolve.mjs --milestones 70`            |
| WebView debug doctor       | `node .agents/skills/verify-vois-webview/scripts/doctor.mjs`                            |
| Android inspector evaluation | `node .agents/skills/verify-vois-compat/scripts/eval-android.mjs [--list] [--trace] ['<expression>']` — `--trace` saves before/after phone screenshots per step (default `apps/website/.tmp/verify/trace/`, aim it at the evidence dir with `--trace-dir <path>`) |
| Production webview capture | `node .agents/skills/verify-vois-compat/scripts/prod-webview-capture.mjs --seconds N [--reload] [--bodies --match '/v2/'] --out <file.jsonl>` — Network/console/exception evidence from the device webview (works on release builds); stdout prints origin+path only, never query strings |
| Legacy-fallback repro (desktop) | `node .agents/skills/verify-vois-compat/scripts/repro-legacy-fallback.mjs --milestone 83 --seconds 30 [--url <production-or-preview-url>]` |
| iOS inspector evaluation   | `node .agents/skills/verify-vois-native/scripts/eval-ios.mjs '<expression>'`            |
| iOS inspector method       | `node .agents/skills/verify-vois-native/scripts/send-ios.mjs <method> '<json>'`         |

## Troubleshooting

- **The browser dies with a `dyld` or `fspy` error.** Vite Task tracing injected an arm64 dylib into the x86_64 Chromium. Run the sweep with `vp run --no-cache verify:legacy`.
- **`preview exited` or port 8081 is busy.** Another preview owns the port. Stop the process you started earlier, or run the sweep after that preview exits. The script never kills an existing preview.
- **Browser download fails.** The first L2 run needs network access to `chromiumdash.appspot.com`, `chromium.googlesource.com`, and `storage.googleapis.com`. Later runs use the cache.
- **`entry syntax: FAIL`.** The build plugin did not downlevel every entry chunk. Check which file and syntax remain, then fix `vois-downlevel-chunks` rather than lowering the target.
- **`dataRow` is false while `appRoot` is true.** Auth or the API failed. Run `verify-vois-webview`'s doctor and inspect the capture; a 200 with `errcode: 1` is not a pass.
- **`bridgeCaptured` is false.** The page did not select bridge mode or produced no bridge traffic. Check the `?capture=bridge` query and `window.__voisDebugCapture` in the page.
- **A `/__debug/client.js` exception.** The served client no longer parses or runs on the target engine. Fix `apps/website/plugins/debug-client-bridge.js`; do not filter it.
- **Chrome 64 needs the AbortController polyfill.** It is already in `apps/website/src/polyfills.ts`; do not remove it while 64 remains the measured floor.
- **Chrome 63.** Do not run it. The `\p{Emoji}` regex in `polyfills-legacy` is a parse error on that engine.
