# Bluetooth activation

The QR sheet renders one code per Bluetooth AI-translate unit, and each code opens the activation page that binds the headset to an account.

## Sub-features

- `sheet-render` renders the batch of codes, one QR per unit, labelled with its uuid.
- `activate-missing-code` tells the user when the link carries no activation code.
- `activate-info` shows the code's name, status, deadline, bound account, and code: 已激活 with `{date} 到期`, or 未激活 with 最晚激活日期：`{date}`; any other status shows the alert 该激活码处于本页面无法展示的状态。.
- `activate-confirm` binds an unactivated code to the signed-in account after a danger confirm modal.

## How to get to it (user POV)

- `#/qrcode-scan` is the sheet itself: a printable page, not linked from anywhere in the SPA.
- Scanning a code opens `#/shared/qrcode/bluetooth-ai-translate-active?uuid=<uuid>` inside the App; `docs/native/android/v5.0.4+504/entry-points.md` lists "scanned `/shared/qrcode…` URL" as a native entry point.

## Driving it with ego-browser

Preconditions:

- No backend needed for the sheet; the activation page needs mode R (it queries the code and the signed-in account).
- Do not confirm an activation unless the run is about binding hardware.

- **Sheet.** Run `await page.goto("http://localhost:3021/#/qrcode-scan")`. The header reads `QR code scan` (the one English header in the app) and `main` holds one `img` per code, each with the uuid as its `alt` text and as its `figcaption`. The codes are a hardcoded batch in the page source, so the count is stable.
- **Agree with the sheet.** Every `img[alt]` is a uuid and its caption matches its `alt`; there are no duplicated uuids. Reading a code's target is not possible from the DOM — the QR is a data URL — so the mapping is asserted through the next step.
- **Missing code.** Run `await page.goto("http://localhost:3021/#/shared/qrcode/bluetooth-ai-translate-active")` with no query. The header reads 激活蓝牙耳机翻译 and `main` reads 该链接缺少激活码。with a 重试 action; the capture gains `POST /v2/user/get-my-user-info` (the signed-in account) but no `get-uuid-info` code query.
- **With a code.** Append a uuid from the sheet: the header is 激活蓝牙耳机翻译 and `main`'s `h2` is the captured `info.name` (for example 蓝牙耳机翻译使用期一年). The status card reads 已激活 with `{date} 到期`, or 未激活 with 最晚激活日期：`{date}`; an activated code also shows 绑定账号信息 with 微喇号 and 昵称 when the response carries the bound account. 激活码 prints the response's `info.uuid`.
- **Activate modal (read-only).** Only an 未激活 code carries the 激活 button. Clicking it opens a danger modal titled 确认激活？ with the body 该激活码将激活到以下账号, the signed-in account's nick and 微喇号, and the warning 激活码激活后将立刻作废，请知晓后再操作！. Press 取消; do not press 确定.
- **Proof.** Write `apps/website/.tmp/verify/bluetooth-activation/sheet.png`, `sheet.json` with `{ codes: 20, unique: 20, firstCode: "<uuid>" }`, and `activated.aria.txt` for one code. The screenshot is the proof for the sheet: the codes are images.

## Gotchas

- The activation page treats the query as the source of truth for which unit to inspect, and it prints the response's own `info.uuid` under 激活码. Assert 激活码 equals the captured `info.uuid`; a wrong uuid silently inspects a different unit.
- Loading the page is read-only (it queries the code and the signed-in account); confirming the activation writes a binding to a real unit and makes the code unusable at once. Verify the info card, and confirm only when the run is explicitly about binding.
- An already-activated code shows 已激活 and its bound account; a fresh code shows 未激活 and the activate-before date. Both are pass states — assert the structure, the name, and the echoed code, not one specific status.
- A session-expired account answer renders the query error card inline — the message 会话已过期，请重新进入页面。 with a 登录 link to `#/login`, no 重试 and no 关闭. The 重试 action belongs to ordinary query errors.
- The sheet has no in-app entry point; a run that depends on clicking through the app cannot reach it.
