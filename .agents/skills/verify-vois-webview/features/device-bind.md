# Device pairing

The device list's dev-server-only 添加设备 section opens a 配对码 page: the user enters the 6-digit code shown on a hardware device, taps 配对, and waits until the device accepts or rejects the binding. Acceptance returns to the previous page and refreshes the device list; rejection and errors return to the editable form with the reason shown.

## Sub-features

- `bind-entry` is the 添加设备 section above 已连接设备 on the device list, rendered only on the DevServer (`import.meta.env.DEV`): its 输入配对码 row opens `#/devices/bind`. Production builds hide the entry.
- `bind-form` is the 配对码 page: title 配对码, heading 手动设置, six numeric code boxes (accessible group name 6位配对码), the hint 输入设备上显示的6位配对码, and the full-width 配对 button. The first empty box is focused on open; digits only, focus advances as digits are typed, Backspace clears and moves back, and a pasted or autofilled code spreads across the boxes.
- `bind-incomplete` shows the inline alert 绑定设备验证码不完整 and outlines every box in error when 配对 is submitted with fewer than six digits; no request leaves the page and the first empty box is focused.
- `bind-waiting` shows the status 等待设备接受… with the boxes and 配对 button disabled from submit until the device answers.
- `bind-accept` returns to the previous page (the device list when entered from it) after dropping the cached device list and refreshing it, so the newly bound device appears in 已连接设备.
- `bind-reject` shows 设备拒绝绑定 and returns to the editable form with the entered code kept and the last box focused.
- `bind-error` shows 验证码错误 for server result code 30, otherwise the server message or 绑定失败，请重试; the form returns to editable with the code kept. Result code 30 also outlines every box in error (`aria-invalid="true"`) and puts focus on the last box, clearing once the code changes.
- `bind-unavailable` shows 绑定不可用 with a reason (当前环境暂不支持网页绑定。 when the Weila session has no credentials, the session-ended copy when kicked, or 绑定失败，请重试 for an init/login failure) and a 重试 button that starts the session again. While the session is still initializing, `main` shows only a `role="status"` 加载中… (no boxes yet, not 绑定不可用).

## How to get to it (user POV)

- In-app link (DevServer only): 设备管理 (`#/`) → 设备 (`#/devices`) → 添加设备 → 输入配对码 (`#/devices/bind`).
- In-app link (DevServer only): open `#/devices` directly, then choose 输入配对码.
- URL-only route (no native entry is documented for it): open `#/devices/bind` directly.
- Use the header 返回 to leave the page.

## Driving it with ego-browser

Preconditions:

- The device-list preconditions, plus `VITE_DEBUG_CHAT_ACCOUNT` / `VITE_DEBUG_CHAT_PASSWORD` in `~/.vois/.env` so the Weila session can sign in on the DevServer. Without them the page renders 绑定不可用 and the form is unreachable.
- The Weila session is not held by another 129-seat client while driving; see Gotchas.

- **Open from the list.** Run `await page.goto("http://localhost:3021/#/devices")` and wait for the list. `main` shows the 添加设备 heading and an 输入配对码 link whose href is `#/devices/bind`. Click it: the URL becomes `#/devices/bind` and the header title is 配对码 (the session boot screen may show 加载中… briefly first).
- **Check the form.** Wait for six `main input` boxes; the group's accessible name is 6位配对码, each box is `6位配对码 <n>`, the first box has focus, `main` shows 手动设置, 输入设备上显示的6位配对码, and the 配对 button. If the page instead shows 绑定不可用, record its reason and stop.
- **Incomplete code.** Run `await page.keyboard.type("12")`, then `await page.click('loc=role:button[name="配对"]')`. `[role="alert"]` reads 绑定设备验证码不完整, every box has `aria-invalid="true"`, focus is on `6位配对码 3` (the first empty box), and no session request was sent.
- **Clear and enter a bad code.** Press Backspace three times (focus is on the empty third box: one press moves back, the next two clear the digits; the alert clears). Type `000000`; the boxes read `000000` and focus is on `6位配对码 6`. Click 配对: the status 等待设备接受… and disabled boxes/button appear, then the real gateway answers with the inline alert 验证码错误 and the form is editable again.
- **Acceptance path.** With a real hardware device in pairing mode, enter the code shown on the device and click 配对. While waiting the status reads 等待设备接受…. On approval the page returns to the previous page (`#/devices` when entered from the list), the cached device list is dropped, `POST /v2/subuser/manager-get-all-device` runs again, and the newly bound device appears in 已连接设备; on refusal the alert reads 设备拒绝绑定. Without a pairing device, record this journey as skipped with the missing precondition.
- **Unavailable state.** On a build without session credentials the page shows 绑定不可用, the reason 当前环境暂不支持网页绑定。, a 重试 button (which starts the session again), and no code boxes.
- **Back.** Choose 返回: from an in-app entry the URL returns to `#/devices`; on a cold deep load the capture gains a `close-page` bridge event.
- **Proof.** Write the screen state to `apps/website/.tmp/verify/device-bind/<case>.png` (and an aria snapshot when the case asserts text), plus the captured state values. Never print credentials or session tokens.

## Gotchas

- The page signs in the Weila Web SDK session on open. Its login uses the single 129 seat and is shared with `/chat`; opening the bind page in a new tab can kick another tab's session. Reuse one tab for chat and binding.
- `000000` is accepted by client validation as six digits; the 验证码错误 message comes from the real gateway (result code 30), not from the form. Result code 30 outlines every box (`aria-invalid="true"`) and focuses the last box until the code changes. Never type a guessed code that could be active: a valid code sends a real bind request to the device.
- A slow Weila session shows the `role="status"` 加载中… screen before the form or 绑定不可用; do not read that as an empty page or an error.
- The waiting state ends only when the device answers; there is no client timeout after the request ack. Leaving the page drops the listener.
- The gateway answer can arrive before the submit promise settles; the page subscribes before submitting, so a wait-then-subscribe flow is not equivalent.
- Production WebView currently has no Weila session credential, so this page only reaches the form in dev/debug builds, and the device list hides its 添加设备 entry outside the DevServer (`import.meta.env.DEV`). The 绑定不可用 copy remains the expected state for a direct `#/devices/bind` visit in production until the credential path lands.
- The shared browser profile injects a translation extension toolbar into every snapshot; those nodes are not app UI.
