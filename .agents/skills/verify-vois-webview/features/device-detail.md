# Device detail

One device's page is titled 设备详情 and leads with the device's avatar, its nick, and 激活时间, then four cards: identity (with the SIM rows when the device has a card), the three management entries, the position entries behind the 共享位置 switch, and 解除绑定. Its header back either pops an app page or asks native to close the WebView.

## Sub-features

- `detail-open` opens from the device list and renders that device's fields.
- `detail-header` shows the avatar with a pencil badge on its corner, the nick with its 重命名设备 pencil, and 激活时间: `<date>` (暂无 when the API has none) as the line under the name. Choosing the avatar opens the 裁剪设备头像 cropper (hint 拖动调整位置，双指缩放); an avatar upload error renders directly under the name block, above 激活时间.
- `detail-identity` (card 1) lists 型号, 设备号 with a 复制 action, 版本号, and 微喇号 with a 复制 action from `POST /v2/subuser/device-get-detail`; when the response carries a `sim_card` it appends 卡 ICCID with a 复制 action, 卡到期时间, and 卡片状态 需充值 (only when `recharge`). 流量卡充值记录 is always present. The 缴费充值 entry at the right of the 型号 row renders only when the response carries `sim_card.iccid` and disables while its order is being created; it opens the recharge confirm modal (product name, description, amount in yuan) whose 支付 runs the pay flow owned by `device-recharge.md`. A 复制 button renders only when its value is non-empty.
- `detail-manage` (card 2) offers 群组管理, 联系人管理, and 紧急联系人设置 in normal text. 紧急联系人设置 is hidden while `emergency-contact-get` is pending, hidden when `emergency_support` is false, and hidden when both SOS quotas are 0; a quota fetch that failed (`quota` absent) keeps it visible. An absent flag keeps it.
- `detail-position` (card 3) exists only when at least one of `location_support` / `reminder_support` is true. Inside it, the 共享位置 switch, 位置和围栏, 轨迹记录, and 轨迹上报设置 all gate on `location_support`; 提醒 gates on `reminder_support`. The 共享位置 switch flips optimistically while its write runs (disabled meanwhile), refetches on success, and reverts with an inline error under the switch on failure. A device without location capability (a ZX05 answers both `false`) renders no card at all, matching the native app.
- `detail-unbind` (card 4) is one red 解除绑定 row. Its danger dialog is titled 提示 with the body 是否解除绑定设备？ and 取消 / 确定; 确定 reads 保存中… while the unbind runs, and a failure shows inline inside the dialog.
- `detail-chat` is a fixed full-width **发起聊天** button at the bottom, gated on the `get-feature-support` probe: it renders only when the probe answers `open-session: true`. While the answer is still `unknown` the main keeps its footer padding (no jump), and only `false` removes both button and padding. When shown, a click sends `open-session` with `session-id` = the device's `user_id` as a string and `session-type` = 1. On success it sends `close-page` and native closes the WebView. A build without the protocol answers `Unsupported type: open-session`; the page then toasts 当前 App 版本不支持发起聊天，请升级 App。 and stays put — the same toast also fires client-side, before any bridge call, when the probe has not answered `true`; it is a click-time fallback, not a visibility state.
- `detail-back-pop` pops back to the list when the app has an earlier entry.
- `detail-back-close` sends `close-page` to native when the page is the app's first entry.

## How to get to it (user POV)

- Choose a row on the device list (`#/devices`).
- Open `#/devices/<device id>` directly; native deep-links this way.
- Use the header 返回.

## Driving it with ego-browser

Preconditions:

- The device-list preconditions, plus the id of a device that account owns (the API `user_id`, not the 微喇号).

- **Open from the list.** Run `await page.goto("http://localhost:3021/#/devices")`, then `await page.click('loc=role:button[name*="<nick>"]')`. The URL becomes `#/devices/<user_id>` and the header title is 设备详情.
- **Check the header block.** The name block shows the nick with its 激活时间 line, and the avatar's accessible name is 修改设备头像 (either the avatar or its pencil badge opens the 裁剪设备头像 cropper). 激活时间 equals `activatedAt` of the captured `device-get-detail`, or 暂无 when the response has none. An avatar upload error renders directly under the name block, above 激活时间.
- **Check identity.** Compare the rendered 型号, 版本号, 微喇号, and 卡 ICCID with the captured `device-get-detail`. The 设备号 row shows `imei` and its 复制 button (`aria-label="复制设备号"`) toasts 已复制。 微喇号 (`aria-label="复制微喇号"`) and 卡 ICCID (`aria-label="复制卡 ICCID"`) carry the same copy action; a 复制 button renders only when its value is non-empty. A field that disagrees with the response is the finding. The 缴费充值 entry appears at the right of the 型号 row exactly when the captured response carries `sim_card.iccid`, and disables while its order is creating; 流量卡充值记录 is always present.
- **Check the cards.** Card 2 shows exactly 群组管理 / 联系人管理 / 紧急联系人设置, with 紧急联系人设置 absent while `emergency-contact-get` is pending (on a slow network it appears a moment later) and absent when the quota says both limits are 0; card 3 renders only when `location_support` or `reminder_support` is true, and inside it the 共享位置 switch (`aria-label="共享位置"`), 位置和围栏, 轨迹记录, and 轨迹上报设置 each render unless the capture carries `location_support: false`, then 提醒 unless it carries `reminder_support: false`; card 4 is one 解除绑定 row in red. An absent flag means the row renders.
- **Cold deep load.** Run `await page.goto("about:blank")` then `await page.goto("http://localhost:3021/#/devices/<user_id>")`. The page fetches the device itself (the capture gains `device-get-detail`) and renders the same fields; blanks here mean the row came from a previous page rather than a fetch.
- **Unbind dialog (read-only).** Choose `await page.click('loc=role:button[name="解除绑定"]')`. The dialog's title is 提示, its body 是否解除绑定设备？, its buttons 取消 and 确定 (确定 reads 保存中… while the unbind runs; a failure renders inline in the dialog). Press 取消; do not press 确定.
- **Chat CTA (bridge shape, native only).** The button shows only when the probe answers `open-session: true` (the debug-injected layer overlays all-true on DevServer and real-phone web-debug entries, so the CTA shows there and the click goes through the debug bridge; the real 5.1.1 native bridge answers `errcode -1` — see Gotchas). On a build that shows it, click `await page.click('loc=role:button[name="发起聊天"]')`. The capture gains a `bridge` `send` event whose `protocol` is `open-session` and whose data is `{"session-id":"<device user_id>","session-type":1}`, followed by a `close-page` send when the answer is success. No chat opens in a browser; that answer is not native proof.
- **Back pops.** Starting from the list, reopen the device and choose 返回: `await page.click('loc=role:button[name="返回"]')`. The URL returns to `#/devices` and the capture gains no `close-page`.
- **Back closes.** After the cold deep load, choose 返回. The capture gains a `bridge` event with `"direction":"send"` and `"protocol":"close-page"`, and the URL does not change — native is what closes the page.
- **Proof.** Write `apps/website/.tmp/verify/device-detail/<nick>.aria.txt` and `.png`, plus `close-page.json` holding that single bridge event line (no query strings, no credentials).

## Gotchas

- The header title is 设备详情, not the device's nick; the nick is the heading inside the name block under the avatar.
- 确定 in the unbind dialog really unbinds the device (`POST /v2/subuser/device-unbind`, then the page leaves the list). Stop at 取消 unless the run is explicitly about unbinding.
- The labels sit in four cards now: identity, management, the position card led by the 共享位置 switch, and 解除绑定. Looking for one flat five-row list on the page is the wrong expectation.
- The copy reads 共享位置 and 解除绑定 (not 位置共享 / 解绑设备), and the unbind body is 是否解除绑定设备？. 确定 turns into 保存中… while the unbind runs.
- The chat CTA's fallback toast is 当前 App 版本不支持发起聊天，请升级 App。 (with the trailing 。); the page also fires it client-side when the probe has not answered `open-session: true`, so a click without a bridge call is that fallback, not a broken click.
- Simulated feature mode applies to every debug-injected WebView — DevServer and real-phone web-debug entries alike. The probe sends once, the debug layer overlays a canned all-true map, `/feature-support` shows the simulated banner, and the `发起聊天` CTA shows; a missing CTA on such an entry is a regression. The NATIVE reply still lands in the capture: VoiChat 5.1.1 answers `get-feature-support` with `errcode -1 Unsupported type` (the protocol is not in this build). To see native truth on a device, use the `/feature-support` page's 调试模拟 switch (`localStorage vois-feature-simulation=off`, documented in `docs/engineering/bridge-feature-support-and-navigation.md`); a build without the debug injection is the other window.
- The id in the URL is the API `user_id` (for example 1848581), not the 微喇号 `user_num` (for example 301010367339) printed on the page.
- 返回 pops only when the app has an earlier entry. Clicking through from the list is expected to pop; a fresh deep load is expected to send `close-page`. Neither is a driver failure.
- Leaving through `router.back()` or a hand-rolled fallback drops the native `close-page` handshake. That is a regression worth reporting, not a shortcut worth taking.
- Snapshot refs go stale after navigation; re-snapshot or use role selectors.
- The detail page gates the 共享位置 switch and the three tracking rows on `location_support` and the 提醒 row on `reminder_support` from its captured `device-get-detail`; an absent or `true` flag renders the row, only `false` hides it. The card itself needs at least one true flag. `device-get-detail` is the authoritative source and feeds the shared device query every child reads. `manager-get-all-device` may still disagree on the flags; no UI renders its values.
- A native deep link to `#/devices/<id>/reminders` still renders the reminders page on a device with `reminder_support: false`; only the detail rows hide. Current native hides the entry, so this path means an older app binary.
- The drive never assumes the debug devices' flag values. Capture `device-get-detail` first and set the card-3 row expectations from the captured `location_support` / `reminder_support`; when no drivable device presents an explicit false, record the hidden state as skipped with the unit tests plus review as its evidence, never as a passed drive. A real user-account ZX05 (UNIPRO_ZX) answers `location_support: false` and `reminder_support: false` with no `enable` field anywhere in the response (verified 2026-11-13 via the app's web debug on port 3021); the debug account's devices all answer `true` on `device-get-detail`.
- `device-get-detail` is the authoritative source for `sim_card`; when its response carries none, 卡 ICCID, 卡到期时间, 卡片状态, and the 缴费充值 entry do not render, while the 流量卡充值记录 link stays. `manager-get-all-device` may also carry `sim_card`, but no UI reads its value.
