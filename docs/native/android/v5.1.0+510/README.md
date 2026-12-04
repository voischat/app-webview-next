---
title: 'Overview'
description: 'Android 5.1.0+510 version overview: identity, what this pass read, and the session-bridge finding.'
---

# Android 5.1.0+510

| Field           | Value                                                              |
| --------------- | ------------------------------------------------------------------ |
| Artifact        | `android-5.1.0+510` (see `docs/native/index.json`)                 |
| Package         | `vender/WL_V5.1.0_Code510_11281516.apk` (untracked)                |
| SHA-256         | `c4cab440215e8f2bd9ec02abb597bc99fc3bd300a521a67b2a2270145e491203` |
| `applicationId` | `com.voistech.chat`                                                |
| Version         | 5.1.0 (code 510)                                                   |
| Build           | flavor `baseCn`, type **debug**, build time `11281516`             |
| SDKs            | min 24, target/compile 36                                          |
| Server          | `https://api.voischat.cn`                                          |
| Analyzed        | 2026-12-04, jadx 1.5.6                                             |

This package is a debug build. Its identity differs from 5.0.8 in `minSdk`
(23 to 24) and the build time. This pass read only the bridge and chat-session
surfaces. It did not diff the full package.

## What this pass found

- `com.voistech.chat.ui.web.bridge.BridgeType` still lists eight types:
  `close-page`, `get-location`, `get-page-params`, `get-permissions`,
  `read-clipboard`, `start-location`, `wechat-app-prepay`, `write-clipboard`.
  There is no `open-session` type, so H5 cannot open a chat on this build.
- The session type values and the native chat entry are unchanged from 5.0.8.
  See [session-bridge.md](/native/android/v5.1.0+510/session-bridge).
- The device detail screen still ends with the fixed **发起聊天** button
  (`section_send_msg` / `tv_send_msg`). Its handler opens `SessionActivity` with
  the device user id and `SESSION_SINGLE`.

## Docs

| Doc                                                                  | Content                                                       |
| -------------------------------------------------------------------- | ------------------------------------------------------------- |
| [session-bridge.md](/native/android/v5.1.0+510/session-bridge)       | session types, session key, `SessionActivity`, proposed bridge |
| [bridge-protocol.md](/native/android/v5.0.4+504/bridge-protocol)      | transport and envelope, unchanged                             |
| [location-bridge.md](/native/android/v5.0.8+508/location-bridge)      | 5.0.8 additions, unchanged here                               |

## Known unknowns

- The release build was not read.
- Nothing here is runtime-verified.
- The iOS implementation of `open-session` was not found in the 5.0.3 archive.
  Short Swift keys can be inline, so runtime confirmation is still pending.
