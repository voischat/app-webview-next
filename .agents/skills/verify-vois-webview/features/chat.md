# Chat（设备聊天页）

Routes: `#/chat`（会话列表）, `#/chat/session?sessionId=…&sessionType=…`（聊天页）.
Entry kind: **URL-only** — both routes render, but nothing in this app links them and
no native entry points at them yet. Lane doc: `docs/engineering/device-chat-parts.md`.

Behavior comes from `@vois/weila-sdk-ui` `./parts`; visuals are local. The chat SDK
logs in as the fixed debug account in dev/debug builds (env `VITE_DEBUG_CHAT_*` from
`~/.vois/.env`); production without native-delivered chat credentials renders the
controlled 聊天不可用 screen with retry.

## Preconditions

- Baseline preconditions from the README, plus the chat seat: the SDK takes one
  WebSocket session per account, and a second login kicks the first (global seat
  kick). Close other chat pages on the same account before driving.
- Chat data is account-bound: the debug account's session list is whatever the
  chat server holds for 疯狂星期五 (12679166 / 1541034). An empty list is a valid
  state, not a failure — the capture's `[MOD:session] 会话列表:` line is the truth.

## Journeys

1. **List render.** `http://localhost:3021/#/chat` → rows sorted most-recent-first,
   each with avatar, name, type label (个人/群组), last-message preview, trash
   affordance. SDK labels come from `translateWeilaUi`; row strings from the app
   `chat.*` locale namespace. Empty list renders 暂无频道.
2. **Open a session.** Click a row → `/chat/session` for that id; header shows the
   session name; history bubbles render (self right, others left with sender name);
   the audio bubble shows a play button. A `latestMsgData` without a usable
   timestamp renders no time (never an epoch date).
3. **Send text.** Type in the composer, press Enter or 发送 → the bubble lands in
   the list. Side effect in the capture: `[MOD:session] 发送消息成功,返回结果id: …`.
   The gate sequence is check → clear → send; the composer clears before the send
   resolves.
4. **PTT hold.** Pointer-down on the mic button flips it to 松开发送 (recording),
   pointer-up back to 按住说话. Desktop browsers raise a real mic permission prompt
   on first use; `--use-fake-device-for-media-stream` covers it in scripted runs.
   Denied mic surfaces the error toast through the part's `onError`.
5. **Dark theme.** `?theme=dark` rides the debug page params; both pages render the
   dark token set with no light leakage.

## Gotchas

- The audio floor is Chrome 74 (SDK worklets ship class fields; `addModule` fails
  with AbortError on 70–73). PTT and audio playback degrade to a disabled state
  with a reason line; text chat is unaffected.
- `weila_login` needs `{ md5: true }` for the WebSocket gateway — a plaintext
  password answers 105 账号或密码错误 regardless of correctness.
- Parts' `getCore` must read a reactive source. A plain module variable makes every
  part's `watch(getCore, { immediate: true })` run once with core null and never
  again — the singleton exposes the core through a `shallowRef`.
- Running tests that touch the parts from the repo root loads the root config and
  bypasses the website `test` block (sdk-ui inline + core mock) — run them from
  `apps/website`.
- The pinned sdk-ui 0.2.0 needs the local `dbEnum` patch; drop it when work ships a
  core release containing the export.
