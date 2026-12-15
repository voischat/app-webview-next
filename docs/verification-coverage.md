# Verification coverage matrix

What each layer proves, what has actually been proven, and where the gaps are.
Statuses are evidence-based; a layer pass is never a pass for another layer.
Last updated 2026-12-15 (production-webview audit on MI 8 / Android 10 /
WebView Chrome 83, release app 5.1.0; see
`docs/production-webview-audit-2026-12.md`).

## Layers

| Layer | Command (from workspace root) | Engine / bridge | Evidence home |
| --- | --- | --- | --- |
| L1 fast | `vp run verify:fast` | Node, real seams / fakes | CI on every PR |
| L2 legacy | `vp run --no-cache verify:legacy [-- --target 64]` | desktop Chromium 70, fake bridge | `apps/website/.tmp/verify/compat/legacy/<target>/` |
| L3 doctor | `vp run verify:device [-- --port N]` | live servers + adb probe + runbooks | stdout / `--json` |
| L3 iOS | `.agents/skills/verify-vois-native/SKILL.md` | iPhone WebKit, real bridge | `.tmp/verify/compat/device/ios/` |
| L3 Android 12+ | AndroMeld MCP flow | real WebView, real bridge | `.tmp/verify/compat/device/android/` |
| L3 Android ≤11 | `.agents/skills/verify-vois-compat/scripts/eval-android.mjs` | real WebView, real bridge | `.tmp/verify/compat/device/android/` |
| Behavioral | `.agents/skills/verify-vois-webview/SKILL.md` + `features/` | DevServer, fake bridge | `.tmp/verify/<feature-id>/` |
| Production artifact | `vp run preview:production` (8080, `--debug`) | production build + debug plugin | run notes |
| Production live | `.agents/skills/verify-vois-production/SKILL.md` | deployed bundle + release app on a real phone, real bridge, CDP | `.tmp/verify/compat/device/android/prod-audit-*/` |

## Bridge protocols × layers

L1 = `apps/website/src/bridge/contract-matrix.test.ts` and page tests. Desktop =
DevServer drive with the debug bridge. Device = real native bridge.

| Protocol | L1 | Desktop | Android ≤11 device | iOS device |
| --- | --- | --- | --- | --- |
| `get-page-params` | ✓ matrix | ✓ today | ✓ 2026-12-14 phone, 3× errcode 0 | — |
| access token (mint / bridge) | ✓ matrix | ✓ doctor mints | ✓ phone ran authenticated as its account | — |
| `get-feature-support` | ✓ pages/feature-support.test.ts | ✓ simulated all-true | ✗ native 5.1.1 answers `errcode -1 Unsupported type` (2026-12-14, clientId-attributed); web-debug entries run the simulated overlay by default, so gates read all-true and the CTA shows — the `/feature-support` 调试模拟 switch (`vois-feature-simulation=off`) reveals native truth | — |
| `open-session` + `close-page` | partial | ✓ today (desktop handshake send→receive→close-page) | ✓ 2026-12-14 cold-start round 2: real `SessionActivity` opened, capture sequence send→`errcode 0`→close-page (the probe protocol is absent, the session protocol is not) — observed from the detail CTA path and (cold-start round 5) from 测试工具's 测试群会话, which opened a real native group session; the plain main entry does not send it | — |
| `get-permissions` | ✓ matrix | ✓ simulated | ✓ 2026-12-14 R10 on device (location: true) | ✗ 5.0.6 lacks it |
| `get-location` | ✓ matrix | ✓ simulated | ✓ 2026-12-14 R10 on device (`start-location` interval 5000 → `get-location` gcj02) | ✗ 5.0.6 lacks it |
| `write-clipboard` / `read-clipboard` | ✓ matrix | ✓ simulated | ✗ never driven on device | ✗ 5.0.6 lacks write |
| `navigate-to` | — | ✗ not deliberately driven | ✗ | — |
| WeChat pay (`pay-method=wechat`) | ✓ matrix payment cases | ✗ simulated only | ✗ needs a real transaction (safe observation only) | ✗ |
| QR scan entry (`qrcode-scan`, `shared/qrcode/…`) | — | ✗ | ✗ | — |

## Features × device

The 12-feature map (`verify-vois-webview/features/`) is the behavioral checklist.
Desktop status is today's sweep; device status is the real phone (Android 10,
Huawei WebView 92) unless stated.

| Feature | Desktop 2026-12-14 | Real device |
| --- | --- | --- |
| device-list | ✓ | ✓ 2026-12-14 (rows, agreement, relay) |
| device-detail | ✓ (renewal entry too) | ✓ identity card + back-pop; CTA blocked by feature-support |
| device-location (map, fence, track, track-setting) | ✗ not re-run today | ✓ 2026-12-14 R10: AMap tiles + device marker + track 59/59 points double-agreed; real-native `get-permissions`/`start-location`/`get-location` errcode 0; fence read-only (`geofence-get`); fence write and track-setting still open |
| device-recharge | ✓ entry only | ✓ 2026-12-14 R6: renewal empty state, 53/53 records field-exact |
| device-reminders | ✗ | ✓ 2026-12-14 R8: empty state, form defaults, repeat/date sheets, empty-content dialog; writes skipped |
| device-groups | ✗ | ✓ 2026-12-14 R7: group empty state, manager groups, group-number search; detail unreachable (no joined groups) |
| device-contacts | ✗ | ✓ 2026-12-14 R9: list, emergency quotas 3/2/5, add-picker 6 friends; writes skipped (the two 404 endpoints are different calls) |
| translation-settings | ✓ index/friends/6-of-6/groups/devices | ✓ 2026-12-14 R5 |
| account-switching | ✗ | ✓ 2026-12-14 R5 (home account list) |
| help-and-feedback | ✓ all read paths, 60-char cap | ✗ |
| report | ✓ forms render | ✗ |
| bluetooth-activation | ✗ | ✗ (needs a scanned code / native scan path) |

## Native entry points

`docs/native/android/v5.0.4+504/entry-points.md` lists 8 native → H5 entries
(help, settings, multi-translation, report-user, report-group, sub-hardware
`webUrl`, debug, scanned `/shared/qrcode`). Only the **debug entry** has been
driven live on a device (2026-12-14). The H5 side of help/settings/report is
covered on desktop; the native param contract for each entry is proven only by
decompilation, not live.

## Known blockers

- **iOS**: no iPhone attached (tooling present). The whole iOS L3 is stale until one is.
- **Android 11 and 12+**: two Android 10 devices have run the adb path (Mate 20
  Pro / Huawei WebView 92, debug entry; MI 8 / WebView Chrome 83, production
  entry, 2026-12-15). AndroMeld (12+) is untested in this lane. The 10 vs 11
  difference is unproven either way until an 11 device is attached.
- **Production release builds expose `webview_devtools_remote`** (observed on
  5.1.0, no DEBUGGABLE flag): CDP attach works against the production webview
  and `prod-webview-capture.mjs` turns that into network/console evidence.
  The "debug builds only" claim earlier in the Android runbook is wrong for
  5.1.0. Production-webview findings (double chunk load on Chrome < 105,
  missing `sim_card`, hidden chat CTA) live in
  `docs/production-webview-audit-2026-12.md`.
- **Writes** (unbind, fence, reminder, feedback submit, payment): need a
  sacrificial device and an explicit run scope; never drive them as part of a
  general sweep. The debug account's sacrificial device is not yet recorded.
- **Backend**: the two 404 endpoints in the 2026-11-28 note (`POST /v2/device/contacts`,
  `/v2/device/emergency-contacts`) are gone from current code — the client
  migrated to `/v2/subuser/emergency-contact-*`, all 200 in production captures
  (2026-12-15). The production-audit handoff marks the item obsolete; backend
  may retire the old paths.
- **`get-feature-support` on 5.1.1 answers `-1`** (confirmed by a cold-start
  agent on 2026-12-14): the protocol is absent from this native build. The
  simulated overlay masks it on every debug entry, so CTA claims on device are
  claims about the simulation, not the app; use the 调试模拟 switch for native
  truth. Cold-start round 1 score: 4/5.

## Fill plan

1. ~~Map pages on device~~ done 2026-12-14 R10 (location + track + fence read-only;
   `track-setting` and the fence WRITE path remain, write-red-lined).
2. **Protocol probes on device**: `permission-test.vue`, `write-clipboard` via a
   test page, `close-page` (visible close), `navigate-to`.
3. **Remaining desktop journeys**: 6 unrun features above, per their maps.
4. **5.1.1 feature-support investigation**: capture the raw reply, compare with
   `docs/native/android/v5.1.0+510/session-bridge.md`.
5. **Native entry sweep**: launch each of the 8 entries on a device and assert
   the param contract (`get-page-params` receive vs the entry doc).
6. **iOS + Android 11/12+**: blocked on hardware; run the existing runbooks when attached.
