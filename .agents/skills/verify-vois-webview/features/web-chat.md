# Device web chat

`#/devices/<device id>/chat` is the in-app chat with a device over the Weila IM WebSocket. It exists only where the web session carries saved login credentials (`login.vue` dev/debug logins); production bridge sessions render no chat because the CTA falls back to the native handoff (see `device-detail.md` detail-chat).

## User-facing behavior

- The header title is the device nick (from the shared `device-get-detail` query); back stays page-level (`PageHeader` + `usePageBack`).
- A status banner reflects the `useWebChat` machine: 连接中… while init+login run, 正在同步消息… while data prepare runs, and an error state with a 重试 button (`no-credentials` renders its own copy). Ready hides the banner and enables the composer.
- History loads from the SDK's IndexedDB (latest 50 via `weila_getMsgDatas`) and renders as bubbles: own messages right-aligned green with an HH:mm timestamp (SDK `created` is epoch seconds; the machine normalizes to ms), incoming messages left. Non-text messages render the 暂不支持的消息类型 placeholder. Empty session shows 还没有消息，发一条试试.
- Sending: 发送 (or form submit) appends a pending bubble marked 发送中 immediately, then `WL_EXT_MSG_SEND_IND` upserts the confirmed record (input clears). A `false` from `weila_sendTextMsg` removes the bubble and toasts 发送失败，请重试。 Opening the session marks it read (`weila_setSessionMsgRead` with the latest msg id).
- A kickout event flips the machine to error (kicked) and tears the core down; the SDK login (clientType 129) kicks the debug-minted session, so the machine swaps the newest SDK token into the credential session right after prepare completes and the app's signed `/v2` calls keep working.

## How to get to it (user POV)

- 发起聊天 on a device detail with a dev login (routes in).
- Deep load `#/devices/<device id>/chat` directly.

## Driving it with ego-browser

Preconditions: a dev login whose account owns the device (`#/devices/<id>` renders first).

- **Open + history.** `await page.goto("http://localhost:3021/#/devices/<id>/chat")`; wait ~10 s for the SDK login + prepare. No banner means ready. Bubbles render from history; `[data-test="chat-message-mine"]` / `[data-test="chat-message-theirs"]` count them.
- **Send.** `await page.fill('loc=css:[data-test="chat-input"]', "…")` then click `[data-test="chat-send"]`. The last own bubble gains the text without 发送中 within a few seconds. Re-enter the page and confirm the text renders again from history — that is the persistence proof (the SDK's chat traffic rides its own WebSocket, which the fetch-based capture cannot see).
- **Disabled paths.** With the input empty, 发送 renders pale (disabled); the input itself disables while the machine is not ready.

## Gotchas

- The first SDK login in a browser tab kicks any earlier clientType-129 session (including one from `#/dev/web-chat-spike`); the token swap keeps HTTP alive, so a burst of 401-style auth expirations after login is the old session being replaced, not a bug.
- The message list tops out at the latest 50 messages; no pagination exists yet.
- The device must own `user_id`; the chat session id is `String(device.userId)`, not the 微喇号.
- The spike page `#/dev/web-chat-spike` (DEV-only) runs init/login/prepare against the same machine-free path and remains as a debug surface.
