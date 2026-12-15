---
name: verify-vois-production
description: 'Audit the VOIS WebView the way a real user runs it: the deployed production bundle inside the release Android app, entered from the native 设备 → 已绑定设备 flow, with network/console evidence captured over the release build''s DevTools socket. Use when the question is about the production webview (what users actually run) rather than the DevServer, when a release needs a live-production audit, or when reproducing a production-only report.'
---

# Verify the VOIS production webview

This skill audits the **deployed** webview — `https://api.voischat.cn/vois-app-webview-next/` — running inside the release Android app on a real phone. It is not the DevServer: there is no debug client, no doctor, no `events.jsonl`. Evidence comes from the release build's own DevTools socket, the screen, and logcat. First full run: 2026-12-15 (MI 8 / Android 10 / WebView 83, app 5.1.0) — record in `docs/production-webview-audit-2026-12.md`.

## Fingerprint the deployment first

Findings only count for the build users actually run. Fetch the deployed `index.html`, list its asset URLs, and byte-compare against the latest published release zip (`gh release list` / `gh release download`). Verdict per asset: byte-identical / size+Last-Modified match / mismatch. Also confirm `/__debug/client.js` is not referenced. Keep the comparison workspace outside `apps/website/.tmp` (it is not journey evidence).

## Bench setup

- Phone with the release app over USB, `adb devices` shows `device`. Production release builds expose `webview_devtools_remote_<pid>` since app 5.1.0 — probe `/proc/net/unix`, never assume from the debuggable flag.
- `adb shell svc power stayon usb` for the session (a sleeping screen silently invalidates a11y snapshots and can close the webview activity). Revert at cleanup.
- Start one continuous logcat capture for the whole session and keep it running: `adb -s <serial> logcat -v time > <evidence-dir>/logcat-full.txt`. Start it **before** any experiment — logd's chatty collapse can stop emitting raw `InputDispatcher` injection lines later in the day, and this capture is the only reliable record (it settled the 2026-12-15 B3 pop question).

## Attach CDP to the production webview

```sh
adb -s <serial> shell cat /proc/net/unix | grep webview_devtools_remote
adb -s <serial> forward tcp:9223 localabstract:webview_devtools_remote_<pid>
curl -s http://127.0.0.1:9223/json/version   # Chrome/<engine>, Android-Package com.voistech.chat
```

Evidence tools (both in `.agents/skills/verify-vois-compat/scripts/`):

- `prod-webview-capture.mjs` — Network/console/exception capture to jsonl per journey: `node …/prod-webview-capture.mjs --seconds N [--reload] [--bodies --match '/v2/'] --out <file>`. Run it before each navigation. URLs are redacted to origin+path at record time; diagnostics go to stderr.
- `eval-android.mjs` — one-shot `Runtime.evaluate` (route, DOM rects, history depth). Never print `location.hash`/`location.search` raw; print the route segment (`hash.split('?')[0]`) — some entries carry tokens in the URL, and the native `已绑定设备` entry itself carries only `cbts`.
- rea's browser provider cannot parse Android-WebView CDP responses — use the scripts above, not `list_browser_targets`.

## Drive

UI input goes through agent-device (taps, snapshots, screenshots); the user watches in the Device panel. One entry point per audit: the native **设备 → 已绑定设备** tab opens `…/#/devices` directly; deep links like `#/devices/<user_id>` are the native page-open style and are legitimate entries — say which kind a journey used. The in-app row click is the user path for detail; if it misfires under automation, fall back to the deep link and note it.

Gotchas proven 2026-12-15:

- Webview a11y bounds go stale after scrolls — presses aim at pre-scroll coordinates and no-op. Re-aim via CDP: element `getBoundingClientRect` center × `devicePixelRatio` (2.75 on MI 8) → physical coordinates.
- The first `wait text` after entering a fresh webview can pass before the a11y tree refreshes; re-snapshot before grepping refs.
- Native dialogs interleave: a 位置信息权限 pre-prompt can cover the track sheet (dismiss with 取消 — never 去设置 unless the run is about permissions).
- After any BACK walk, confirm where you are before screenshotting; BACK can exit the webview activity to the launcher.

## Red lines

- **Writes are red-lined**: unbind, recharge/renew submits, reminder create/save, SOS adds, report submits, fence add, share-location toggle, feedback submit. Observe the request the UI would build, or drive to the dialog and cancel. Never press 确定 on a destructive dialog.
- The signed-in account is a real account on the production backend. Every `/v2` response is production data: extract only the fields you assert on; `token`/`sign`/`appid`/`access-token` and query strings never leave the machine (the capture files are gitignored by design — do not paste from them into PRs, chat, or docs).
- Judge responses by `errcode`, not HTTP status.

## Proof standard

Per journey: the action (verbatim command/tap), the resulting screen (screenshot showing the page's own title), and the side effect (a captured `/v2` row's errcode and asserted fields, UI ↔ capture agreement). A screenshot alone is not proof. An unreachable path is recorded as a skip with the attempted command and unmet precondition — never claimed through another path. Journey inventory: `.agents/skills/verify-vois-webview/features/`. Known production deltas (chat CTA hidden on 5.1.0, support-flag mismatch, `sim_card` gap) are recorded in `docs/production-webview-audit-2026-12.md` — read it before driving so you know what is already known, and update it after.

## Cleanup

Revert `svc power stayon false`; remove this session's `adb forward`s; stop the continuous logcat; park the app on a neutral screen; keep everything under the evidence dir and the decision log (`.audit/<slug>.tsv`).
