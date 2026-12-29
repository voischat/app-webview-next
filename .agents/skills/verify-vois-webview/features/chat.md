# Chat（设备聊天页）

Routes: `#/chat`（会话列表） and `#/chat/session?sessionId=…&sessionType=…`（聊天页）. Behavior comes from `@vois/weila-sdk-ui` `./parts`; visuals are local. The chat SDK logs in with the current session's saved password credentials when they exist (a password sign-in starts the weila session with those same credentials), and otherwise falls back to the fixed debug account (env `VITE_DEBUG_CHAT_*` from `~/.vois/.env`) in dev/debug builds; an entry with neither renders the controlled 聊天不可用 screen with retry. Lane doc: `docs/engineering/device-chat-parts.md`.

## Sub-features

- `chat-list` is `#/chat` (title 消息): rows sorted most-recent-first, each a flat row (no card border) with a 48px avatar, bold name, right-aligned time (today `HH:MM` with no 今天 prefix, 昨天, or `yy/M/d`), a second-line preview, and a right-aligned unread badge (accent pill, `99+` capped, hidden at 0). An invalid session row is dimmed (opacity 60%) and carries the 已失效 badge. Rows enter with a staggered blur-to-clear reveal (reduced motion: opacity fade). Deleting a session is a left swipe (`SwipeActionsRow`, same row pattern as the contacts and reminders lists): dragging the row content left ~24 design px (or a quick left flick) reveals one circular danger 删除会话 action (`aria-label` 删除会话, travel 72 design px, disabled while its delete is in flight); there is no visible trash button at rest and no long-press delete any more. The revealed button opens the dialog 删除该会话？ with the session name and 取消 / 删除频道; confirming runs the SDK delete (a failure toasts 删除会话失败。). Only one row stays open; tapping the open row's content closes the swipe instead of navigating. Empty list renders 暂无频道.
- `chat-session` opens a conversation: the header shows the session avatar and name; history bubbles render (self right on accent green, others left on gray; group sessions add the sender avatar and name above received bubbles only, the name line reserved even when empty); centered time separators appear after >5-minute gaps; the audio bubble shows an outlined play circle, waveform bars that fill with playback progress, the real duration `N"`, and an animated wave only while playing. Newly arriving messages fade/slide in (reduced motion: fade only). Received messages above the entry-time `readMsgId` watermark carry a 新消息 label under the bubble. A `lastMsgData` without a usable timestamp renders no time (never an epoch date). When earlier history exists above the viewport a round arrow button appears at the bottom-left (`aria-label` 回到底部); tapping it scrolls to the newest message.
- `chat-kicked`: when the SDK reports kickout (`WL_EXT_KICKOUT_IND` — the same account logged in elsewhere, or the socket dropped), both pages swap to the 聊天不可用 screen with the reason line 聊天会话已结束（在其他端登录或连接断开） and a working 重试 button that restarts the session; a stale in-flight start does not overwrite that state.
- `chat-send` types in the composer (`输入消息…`) and sends with Enter or the paper-plane 发送 button; the composer also carries 发送图片 / 发送文件 icon buttons that open the image and file pickers. Enter during IME composition is ignored (it commits the composition, not the message). A failed send toasts 消息发送失败。; a blocked send toasts 当前无法发送。.
- `chat-ptt` is the floating mic FAB above the composer's right side: pointer-down flips it to 松开发送 (a static danger fill), pointer-up back to 按住说话. Denied mic surfaces the error toast through the part's `onError`. When audio is unavailable the FAB is disabled and a notice above the composer reads 当前设备不支持语音。; playback of an already received voice bubble has no such disabled state.
- `chat-theme` is `?theme=dark`, which rides the debug page params; both pages render the dark token set with no light leakage.

## How to get to it (user POV)

- In-app link: home row 消息 → `#/chat`.
- URL-only: `#/chat/session?sessionId=<id>&sessionType=<type>` — nothing links it and no native entry points at it yet.
- Deep load `#/chat` directly.

## Driving it with ego-browser

Preconditions:

- Baseline preconditions from the README, plus the chat seat: the SDK takes one WebSocket session per account, and a second login kicks the first (global seat kick). Close other chat pages on the same account before driving.
- Chat data is account-bound: the debug account's session list is whatever the chat server holds for 疯狂星期五 (12679166 / 1541034). An empty list is a valid state, not a failure — the capture's `[MOD:session] 会话列表:` line is the truth.
- SDK labels come from `translateWeilaUi`; row strings come from the app `chat.*` locale namespace.

- **List render.** From `#/` choose 消息 (or run `await page.goto("http://localhost:3021/#/chat")`): the title reads 消息 and the rows match the capture's session list order. Each row is a single button wrapped in a `SwipeActionsRow`; no trash button renders beside the row at rest (the 删除会话 button is always in the DOM, opacity 0 with `pointer-events: none`, so a role query finds it before swiping). Left-swipe the row (~24 design px drag or left flick): the row gains `swipe-row-open`, the content translates 72 design px left, and the danger button `loc=role:button[name="删除会话"]` becomes clickable. Tapping it opens the dialog 删除该会话？ with the session name and 取消 / 删除频道 (a click on the row content instead closes the swipe). Delete is a write: 取消 closes the dialog without a call; confirming runs the SDK delete and a failure toasts 删除会话失败。.
- **Open a session.** Click a row → `/chat/session` for that id; the header shows the session avatar and name and the history bubbles render. When earlier history exists above the viewport, a round arrow button appears at the bottom-left (`aria-label` 回到底部); tapping it scrolls to the newest message.
- **Send text.** Type in the composer, press Enter or the paper-plane button → the bubble lands in the list. Side effect in the capture: `[MOD:session] 发送消息成功,返回结果id: …`. The gate sequence is check → clear → send; the composer clears before the send resolves.
- **PTT hold.** Pointer-down on the floating mic FAB (`aria-label="按住说话"`) flips it to 松开发送; pointer-up back to 按住说话. Desktop browsers raise a real mic permission prompt on first use; `--use-fake-device-for-media-stream` covers it in scripted runs.
- **Dark theme.** Append `?theme=dark`; both pages render the dark token set with no light leakage.
- **Proof.** Write `apps/website/.tmp/verify/chat/list.aria.txt`, `session.aria.txt`, and the captured `[MOD:session]` line; never copy credentials or auth parameters.

## Gotchas

- The audio floor is Chrome 74 (SDK worklets ship class fields; `addModule` fails with AbortError on 70–73). PTT degrades to a disabled FAB with the 当前设备不支持语音。 notice; text chat is unaffected.
- `weila_login` needs `{ md5: true }` for the WebSocket gateway — a plaintext password answers 105 账号或密码错误 regardless of correctness.
- Parts' `getCore` must read a reactive source. A plain module variable makes every part's `watch(getCore, { immediate: true })` run once with core null and never again — the singleton exposes the core through a `shallowRef`.
- Running tests that touch the parts from the repo root loads the root config and bypasses the website `test` block (sdk-ui inline + core mock) — run them from `apps/website`.
- The pinned sdk-ui 0.2.0 needs the local `dbEnum` patch; drop it when work ships a core release containing the export.
- Failures toast at the bottom: 删除会话失败。 (list delete), 语音发送失败。 (PTT), 消息发送失败。 / 当前无法发送。 (send).
