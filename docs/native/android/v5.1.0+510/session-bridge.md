---
title: 'Session bridge'
description: 'The native chat entry that the H5 open-session protocol must mirror: session types, session key, SessionActivity, and the missing bridge type in 5.1.0+510.'
---

# Session bridge

Provenance: `com.voistech.common.VIMConstants`,
`com.voistech.common.SessionKeyBuilder`,
`com.voistech.chat.ui.chat.SessionActivity`,
`com.voistech.chat.ui.Router`,
`com.voistech.chat.ui.activity.hardware.SubHardwareActivity`,
`com.voistech.chat.ui.activity.UserInfoActivity`,
`com.voistech.chat.ui.activity.MemberInfoActivity`,
`com.voistech.chat.ui.activity.GroupInfoActivity`,
`com.voistech.chat.ui.web.VoisWebActivity`,
`com.voistech.chat.ui.web.bridge.BridgeType`,
`res/layout/activity_sub_hardware.xml`, `res/values/strings.xml`
in artifact `android-5.1.0+510`. Everything below is read from the package.
Nothing was run.

## What exists

5.1.0 has no `open-session` bridge type. `BridgeType` holds exactly eight
types, and none of them opens a chat:

| Type                | Purpose                   |
| ------------------- | ------------------------- |
| `close-page`        | finish the WebView        |
| `get-page-params`   | page parameter pool       |
| `start-location`    | phone GPS session         |
| `get-location`      | last GPS fix              |
| `get-permissions`   | permission state          |
| `write-clipboard`   | write the primary clip    |
| `read-clipboard`    | read the primary clip     |
| `wechat-app-prepay` | WeChat payment            |

The H5 device detail page therefore has no way to open a chat on this build.

## Session types

`com.voistech.common.VIMConstants` holds the type values. The hex column is the
notation the H5 contract uses; the decimal column is what the dex stores.

| Constant                  | Hex    | Decimal | Meaning       |
| ------------------------- | ------ | ------- | ------------- |
| `SESSION_SINGLE`          | `0x01` | 1       | One person    |
| `SESSION_GROUP`           | `0x02` | 2       | Group         |
| `SESSION_SERVICE`         | `0x08` | 8       | Service       |
| `SESSION_CORP_SINGLE`     | `0x11` | 17      | Corporate DM  |
| `SESSION_CORP_GROUP`      | `0x12` | 18      | Corporate group |
| `SESSION_CORP_GROUP_TMP`  | `0x13` | 19      | Corporate temporary group |
| `SESSION_CORP_DEPT`       | `0x14` | 20      | Corporate department |

`VIMConstants` also defines `SESSION_BT_RF = 241` for the Bluetooth kit chat.
The H5 contract does not include it.

## Session key

`SessionKeyBuilder#getSessionKey(long sessionId, int sessionType)` returns
`sessionType + "_" + sessionId`. The reverse helpers split on the first `_` and
parse the two halves.

```java
public static String getSessionKey(long sessionId, int sessionType) {
    return sessionType + "_" + sessionId;
}
```

## How native opens a chat

`Router#openChatActivity(Context, String sessionKey)` starts `SessionActivity`
with `IntentConstant.KEY_SESSION_KEY`, whose value is `"chat_session_key"`.

`SessionActivity` reads that string extra in both `onNewIntent` and `initData`,
then calls `session().setDefaultBurstSession(sessionKey)`.

Native call sites:

| Screen                | Session key                              | Evidence                          |
| --------------------- | ---------------------------------------- | --------------------------------- |
| Device detail         | `getSessionKey(hardwareUserId, 1)`       | `SubHardwareActivity.java:600-603` |
| User info             | `getSessionKey(userId, 1)`               | `UserInfoActivity.java:208-211`    |
| Group member info     | `getSessionKey(memberId, 1)` if friend   | `MemberInfoActivity.java:358-368`  |
| Group info            | `curSessionKey` (`2_<groupId>`)          | `GroupInfoActivity.java:250-254`   |

The device and user screens call `finish()` after `startActivity`. The H5 page
must keep its own history: a bridge handler should not close the WebView.

## Device detail CTA

`res/layout/activity_sub_hardware.xml:391-419` pins a bottom `LinearLayout`
with id `section_send_msg` to the parent bottom. Inside it,
`TextView` id `tv_send_msg` is full width, 48dp tall, 16sp, with 16dp side
padding and 26dp bottom margin. Its text is `@string/user_info_start_chat`,
which is **发起聊天**.

`SubHardwareActivity#onClick` handles `R.id.tv_send_msg`:

```java
} else if (id == R.id.tv_send_msg) {
    Router.openChatActivity(this, SessionKeyBuilder.getSessionKey(this.hardwareUserId, 1));
    finish();
}
```

## Proposed bridge implementation

The H5 side is `open-session`, defined in
[bridge-contract.md](/native/bridge-contract). Android must add:

1. `BridgeType.OPEN_SESSION = "open-session"`.
2. A handler registered in `VoisWebActivity#registerBridgeHandlers`.
3. Request parsing from `data`:
   - `session-id`: a JSON string. Read it as a string, then `Long.parseLong`.
   - `session-type`: a JSON integer.
4. Validation: `session-id > 0`, and `session-type` is one of the seven values
   above. Answer `-1 "invalid session-id"` or `-1 "invalid session-type"`
   otherwise.
5. Success: answer `BridgeResponseBuilder.buildSuccess(type, "", null)`, then
   call `Router.openChatActivity(context,
   SessionKeyBuilder.getSessionKey(sessionId, sessionType))`. Answer before or
   at `startActivity` so the H5 callback is not left pending.
6. Do not call `finish()` on the WebView activity.

The expected answer on a build without the type is the existing framework
answer, `-1 "Unsupported type: open-session"`. The H5 maps that string to an
upgrade message.

## iOS

The 5.0.3 archive shows no session-opening handler symbol. Its `JSWebView`
coordinator has handlers for `get-page-params`, `close-page`, and Apple Pay.
Short Swift keys can live inline in the instruction stream, so a handler for a
short type string could escape a `strings` scan. Treat the absence as inferred,
not proven, until a runtime run confirms it.

The iOS app does have native "send message" strings
(`device_smart_detail_send_message`, `user_info_send_message`), so the
capability exists in its native UI.

iOS must accept the same `open-session` type and data, map the integer to the
WLSDK session type, and open its chat screen. The integer-to-`WLSDKSessionType`
mapping is unverified and has to be confirmed by the iOS team.

## Evidence

| # | Claim                                                                 | Pointer                                                                                         | Confidence |
| - | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------- |
| 1 | Bridge type list is unchanged and has no `open-session`                | `ui.web.bridge.BridgeType`; full-package `strings` over all dex files                           | observed   |
| 2 | Session type values                                                   | `com.voistech.common.VIMConstants`                                                              | observed   |
| 3 | Session key format is `type_id`                                       | `com.voistech.common.SessionKeyBuilder#getSessionKey`                                           | observed   |
| 4 | Chat screen reads `chat_session_key`                                  | `com.voistech.chat.config.IntentConstant.KEY_SESSION_KEY`, `SessionActivity#initData`           | observed   |
| 5 | Device CTA text and geometry                                          | `res/layout/activity_sub_hardware.xml:391-419`, `res/values/strings.xml` (`user_info_start_chat`) | observed   |
| 6 | Device CTA opens a single session with the hardware user id           | `SubHardwareActivity.java:600-603`                                                              | observed   |
| 7 | User, member, and group screens open person and group sessions        | `UserInfoActivity.java:208-211`, `MemberInfoActivity.java:358-368`, `GroupInfoActivity.java:250-254` | observed   |
| 8 | iOS has no session handler symbol                                     | `JSWebView.Coordinator` symbol inventory; no `open-session` string in the app binary             | inferred   |
| 9 | Release build behavior                                                | not read                                                                                        | unknown    |
| 10 | iOS integer-to-`WLSDKSessionType` mapping                            | not read                                                                                        | unknown    |
