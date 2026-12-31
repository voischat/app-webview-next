# Device list

The device list shows every device the signed-in manager account owns under the 已连接设备 section title, one row per device, and opens one device's detail page. On the DevServer it also shows an 添加设备 section above the list with the 输入配对码 entry; production builds hide that section for now. A row is the avatar, the device's nick, its 型号, and — when the server has a fresh reading — a battery level icon.

## Sub-features

- `list-bind-entry` renders the 添加设备 heading and its 输入配对码 row above 已连接设备 on the DevServer only (`import.meta.env.DEV`); the row opens the pairing-code page (`device-bind.md`). Production builds omit the section and its heading.
- `list-load` renders one row per device the manager API returns, under the 已连接设备 heading.
- `list-row` shows the avatar, the nick in the title-compact size (a blank nick falls back to the device's 微喇号 `userNum`) with the 在线 / 离线 presence label in body size on the same line (deep green when online, deep gray when offline), and a second body-size line whenever the response has a 型号 (`product`) or a battery reading: the 型号 and, when the API's `battery` is 1 to 100, a bordered battery icon with one bar per 20% band (1 to 5 bars) in red below 20% carrying only the screen-reader label 电量 (no percentage text). When `battery` is above 100 the device is charging, and the row shows the battery icon with a bolt and 充电中. A `battery` of 0 shows nothing. Every row uses the same elevated white card as the recharge and renewal lists, with no state fill or border. There is no presence dot and no 微喇号/IMEI line. The list renders online devices first and keeps the server order inside each group, and its rows fade/blur in with a short stagger on first load (reduced motion: opacity fade).
- `list-open` opens the device detail page for the row the user chose.
- `list-recharge-devices` is the 待续费设备 action at the header's top right; it opens `#/devices/recharge` whether or not any device is due.
- `list-empty` keeps the 已连接设备 heading and shows 暂无已连接设备 when the account owns no devices.

## How to get to it (user POV)

- Choose 设备管理 on the home screen (`#/`).
- Choose 添加设备 → 输入配对码 to open the pairing-code page (DevServer only; hidden in production builds for now).
- Header → 待续费设备 (top-right action).
- Open `#/devices` directly; native opens this page by URL.
- Use the header 返回 to leave the page.

## Driving it with ego-browser

Preconditions:

- `node .pi/skills/verify-vois-webview/scripts/doctor.mjs` exits 0 for the instance you launched.
- The signed-in account owns at least one device. With none, report `list-empty` as unreached, record why in `Gotchas`, and skip the rest.

- **Open the list.** Run `await page.goto("http://localhost:3021/#/devices")`, then wait for the capture to gain its call (not for a fixed delay). The capture gains `POST /v2/subuser/manager-get-all-device` with status 200, and `main` shows the 已连接设备 heading followed by the rows. While the query is pending a `role="status"` skeleton renders three `aria-hidden` placeholder rows with a screen-reader 加载中… label; the real list replaces it when the answer lands.
- **Open renewal devices.** Click the header action 待续费设备. The URL becomes `#/devices/recharge`; the header reads 待续费设备 and the capture gains `POST /v2/subuser/simcard-get-all-need-renew`.
- **Read one row.** Inspect the rows with `page.evaluate()` over `main ul li`: each row's text contains that device's `nick` (or its 微喇号 `userNum` when the nick is blank), its 在线 / 离线 label, and, when `product` is not empty, its `product` in the second line. When the captured `battery` is 1 to 100, the row also carries a bordered battery icon whose bar count follows the 20% bands and the screen-reader text 电量, and the text has no `%`; when it is above 100, the row ends with 充电中 and the bolt icon; when it is `0`, neither renders. The second line is absent only when both `product` and the battery reading are empty. The row has no presence dot and no 微喇号/IMEI text.
- **Agree with the capture.** Read the last `manager-get-all-device` event from `.tmp/vois-webview-debug/events.jsonl` and count `responseBody.data.devices`. The number of `main ul li` rows equals that count; the rendered order is the capture order with `online: true` devices moved first, and the capture order holds inside each group. A mismatch means the screen is not rendering this call's data.
- **Open a device.** Choose the row. Run `await page.click('loc=role:button[name*="<nick>"]', { label: "open device detail" })`. The URL becomes `#/devices/<user_id>` and the header title is 设备详情. A synthetic ego tap on the row can stop at focus and leave the route on `#/devices` (observed 2027-01-01); when the URL stays, click the row's inner button from `page.evaluate` — `document.querySelector('main ul button').click()` — or open `#/devices/<user_id>` by URL, and say which kind you used.
- **Proof.** Run `await page.snapshot()` and write it to `apps/website/.tmp/verify/device-list/list.aria.txt`, then `await page.screenshot({ path: 'apps/website/.tmp/verify/device-list/list.png' })`. Both artifacts show the header 设备, the 已连接设备 heading, each row's nick and 型号; neither contains a `token`/`sign`/`appid` value.

## Gotchas

- There is no presence dot: a row states 在线 / 离线 as coloured text, so a row with two lines is the current design, not a regression.
- A blank nick falls back to the 微喇号 (`userNum`) as the row title; do not read that as a missing name.
- The battery icon carries a screen-reader-only 电量 label for 1–100 readings, so `textContent` includes it; only the charging state prints visible 充电中.
- The row no longer prints 微喇号 or IMEI; 设备号 and 微喇号 live on the detail page, behind the row.
- `battery` is `0`, `1` to `100`, or above `100` while charging. `0` means the last reading expired rather than an empty battery, and the row hides the indicator, so a device with no percentage is unknown, not broken. A charging row needs a device whose reading is above `100`; when the fleet has none, use a clearly labelled in-page response fixture for layout only and say so in the report.
- The fleet belongs to the debug account: row count, names, and ids change between accounts and over time. Assert agreement with the capture, never a fixed device name.
- The 待续费设备 action is always rendered; an account with no due cards gets the 待续费设备 page's empty state, not a hidden entry.
- The 添加设备 section is DevServer-only (`import.meta.env.DEV`); a production build shows only 已连接设备 above the rows. Do not report its absence in a production build as a regression until the binding credential path ships.
- A row is a `button`, not a link. On the DevServer `a[href*="/devices/"]` still matches the 输入配对码 link to `/devices/bind` (production has none); select rows with `main ul li` or the row button instead.
- A synthetic ego tap on a row can stop at focus without navigating — the route stays while a JS `click()` on the row's inner button navigates (observed 2027-01-01). That is the drive technique, not a `list-open` failure: fall back to the JS click or the URL entry and record which kind you used.
- `main ul li` also matches the pending skeleton's three `aria-hidden` placeholder rows; wait for the `manager-get-all-device` capture (or select `main ul:not([aria-hidden]) > li`) before counting rows.
- With zero devices the 已连接设备 heading stays and 暂无已连接设备 replaces the rows; there is no seeded fixture to create one, so the journey reports the failure and stops. The endpoint may answer `data: {}` with no `devices` key at all (observed 2026-11-28); that is the same empty list, not an error page.
