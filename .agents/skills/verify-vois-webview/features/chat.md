# Chat（设备聊天页）

Routes: `#/chat`（会话列表）, `#/chat/session?sessionId=…&sessionType=…`（聊天页）.
Entry kind: the list is an **in-app link** — the home nav's 消息 row opens `#/chat`; the session page is reached by clicking a row. No native entry points at either route yet. Lane doc: `docs/engineering/device-chat-parts.md`.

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

1. **List render.** `http://localhost:3021/#/chat` → title 消息; rows sorted most-recent-first,
   each a flat row (no card border): 48px avatar, bold name, right-aligned time (今天 HH:MM /
   昨天 / yy/M/d), second line preview with a right-aligned unread badge (accent pill, 99+
   capped, hidden at 0). Long-press (~500ms) opens the delete confirm; there is no trash
   button. SDK labels come from `translateWeilaUi`; row strings from the app `chat.*` locale
   namespace. Empty list renders 暂无频道.
2. **Open a session.** Click a row → `/chat/session` for that id; header shows the session
   avatar and name; history bubbles render (self right on accent green, others left on
   gray; group sessions add sender avatar + name above received bubbles only); centered
   time separators appear after >5-minute gaps; the audio bubble shows an outlined play
   circle, waveform bars, and the real duration `N"` (elapsed/total clock while playing).
   Received messages above the entry-time `readMsgId` watermark carry a 新消息 label under
   the bubble. A `lastMsgData` without a usable timestamp renders no time (never an epoch
   date).3. **Send text.** Type in the composer, press Enter or the paper-plane button → the bubble
   lands in the list. Side effect in the capture: `[MOD:session] 发送消息成功,返回结果id: …`.
   The gate sequence is check → clear → send; the composer clears before the send
   resolves.
4. **PTT hold.** Pointer-down on the floating mic FAB above the composer's right side flips
   it to 松开发送 (recording, danger-tinted pulse), pointer-up back to 按住说话. Desktop
   browsers raise a real mic permission prompt on first use; `--use-fake-device-for-media-stream`
   covers it in scripted runs. Denied mic surfaces the error toast through the part's
   `onError`.
5. **Dark theme.** `?theme=dark` rides the debug page params; both pages render the
   dark token set with no light leakage.
6. **Kicked seat.** When the SDK reports kickout (`WL_EXT_KICKOUT_IND` — the same
   account logged in elsewhere, or the socket dropped), both pages swap to the
   聊天不可用 screen with the reason line 聊天会话已结束（在其他端登录或连接断开） and a
   working 重试 button that restarts the session; the singleton drops the dead core
   and a stale in-flight start no longer overwrites the state.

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
