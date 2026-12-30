# Device reminders

A device's reminder page lists the alarms set on it, tells the user when there are none, and opens the form that creates one — a form whose rows follow the native order 重复 → 内容 → 响铃时长 → 重复响铃次数, with the 重复响铃间隔 picker card inline below them.

## Sub-features

- `reminders-list` lists each reminder sorted by clock time (`HH:mm`) in a card: a 24px time, a 16px content line, and a 14px grey repeat rule (只响一次 / 每天 / 周一至周五 / the custom day list / 每月 N 日, several monthly days joined with 、). A left swipe on a row reveals one circular 删除提醒 action; confirming 确定要删除该提醒吗？ runs `delete-reminder`.
- `reminders-empty` shows 暂无提醒。 when the device has none.
- `reminders-new` opens the new-reminder form from the floating 新建提醒 button.
- `reminders-open` opens an existing reminder for editing.
- `reminders-form` shows the rows in native's order: 重复 (a picker), 内容 (the text editor), then 响铃时长 and 重复响铃次数 as sheets, followed by the inline 重复响铃间隔 card: a label line with the current value (e.g. 5分钟) above five preset chips 1/2/3/5/10, where one tap selects and `aria-pressed` marks the selection; there is no sheet for it. The 重复 sheet offers 只响一次 / 每天 / 周一至周五 / 自定义 / 每月; 自定义 opens a 选择重复日期 sheet with seven day chips, and 每月 opens the same sheet with 31 day chips; confirming with no day shows 请至少选择一天.
- `reminders-empty-content` intercepts a save with an empty 内容: it shows the inline error 此项不能为空。 under the 内容 row (scrolled into view; instant under reduced motion) and sends nothing — no dialog and no toast.

## How to get to it (user POV)

- Device detail → 提醒 (in-app link; an anchor, `main a[href*="/reminders"]`, not a button).
- Native deep link to `#/devices/<id>/reminders`.
- The floating 新建提醒 button inside the page.

## Driving it with ego-browser

Preconditions:

- This feature answers from the real API: `ext/rmdr/get-all-reminder`.
- The real device id.

- **Open.** From device detail choose 提醒, or run `await page.goto("http://localhost:3021/#/devices/1848581/reminders")`. The header reads 提醒 and the capture gains `POST /v2/ext/rmdr/get-all-reminder` with `errcode: 0`.
- **Agree with the capture.** When `responseBody.data` holds no reminders, `main` reads 暂无提醒。 and there is exactly one `main` button, the 新建提醒 floating button. Otherwise the number of rows equals the number of reminders, and each row shows `time` at 24px, `content` at 16px, and the repeat label at 14px in the secondary grey (只响一次, or the daily/weekday variant).
- **New form.** Run `await page.click('loc=role:button[name="新建提醒"]')`. The URL becomes `#/devices/1848581/reminders/new` and the header reads 新建提醒; the time card holds a three-column inline wheel with listbox handles labelled 时段, 时, and 分, and each logical row carries `role="option"` once; every column sets `aria-selected="true"` on its selected option and `"false"` on the rest, and `aria-activedescendant` on the selected option's id, with each logical option rendered once (2 period, 12 hour and 60 minute options, no `aria-hidden` copies). Dragging a column follows the finger 1:1 and settles with inertia (hour and minute wrap continuously 12 ↔ 1 and 59 ↔ 00 with no position reset, the two-row 上午 / 下午 column clamps at its ends); tapping a row animates it to the center; the mouse wheel steps rows and snaps after a short idle; pressing ArrowUp / ArrowDown moves one option (hour and minute wrap, 上午 / 下午 clamps), PageUp / PageDown move one screenful of options (4 rows for the five-row wheel), and Home / End jump to the first / last logical option — keyboard steps snap instantly, and reduced motion skips the rotation and the settle animation. The rows read, in order, 重复 (只响一次 by default), 内容 (暂无 when empty), 响铃时长 30秒, 重复响铃次数 3次, and the 重复响铃间隔 card shows 5分钟 with the 5 chip pressed. The 重复响铃次数 sheet offers 只响一次 / 1次 / 2次 / 3次 / 5次 / 10次 (只响一次 is count 0): picking 只响一次 shows 只响一次 on the row and disables the interval card — its chips carry `disabled` and the card dims — until the count is 2 or more, which re-enables them. The 重复 sheet offers 只响一次 / 每天 / 周一至周五 / 自定义 / 每月, closed with 取消; 自定义 opens a 选择重复日期 sheet with seven day chips, 每月 opens it with 31 day chips, and confirming with none shows 请至少选择一天.
- **Empty content.** With 内容 empty, press 确定. Nothing is sent; the form stays, an inline `[role="alert"]` reading 此项不能为空。 appears directly under the 内容 row, and no dialog opens. The capture gains no `add-reminder`/`change-reminder` call at this point. Open 内容, type text, and save through its own 确认; the 内容 row then shows the text.
- **Repeat rules survive a round trip.** A weekly rule outside Monday-Friday reads back as its own day list, and a monthly rule (`repeated_type: 3`) reads back as 每月 N 日 (several days join with 、); editing any other field and saving must resend the same `repeated_type` and `repeated`.
- **Open existing.** When a reminder exists, choose its row: the URL becomes `#/devices/1848581/reminders/<reminderId>` with the same form filled in.
- **Proof.** Write `apps/website/.tmp/verify/device-reminders/mode-R/empty.aria.txt`, `new.png`, and `agreement.json` with `{ apiReminders: 0, domRows: 0, emptyText: "暂无提醒。" }`. Do not submit the form: 确定 writes a reminder to a real device.

## Gotchas

- Read capability flags from `device-get-detail`, never from `manager-get-all-device`: the list response can report `reminder_support`/`location_support`/`emergency_support` as false for a device whose detail response reports true, and the UI renders the detail values.

- The time picker is a virtual three-column wheel: 时段 / 时 / 分 (Period / Hour / Minute in en) showing 上午 / 下午, 1–12, and 00–59. The hour and minute wheels wrap continuously like an iOS picker (12 → 1, 59 → 00) during a drag and through keyboard steps with no position reset; the 上午 / 下午 column keeps just its two rows and clamps at the ends. The selected row sits sharp and full opacity in the centered band, while rows above and below fade and blur. The accessible handles are three focusable `role="listbox"` columns labelled 时段, 时, 分 in zh-CN; every logical option renders once (2, 12 and 60), the selected option is the only one with `aria-selected="true"` while the rest are `"false"`, the column's `aria-activedescendant` points at the selected option, and no option is `aria-hidden`. Dragging a column follows the finger 1:1 and flings to a projected row, tapping a row animates it to the center, the mouse wheel steps rows and snaps after an idle pause, and ArrowUp / ArrowDown (one option; hour and minute wrap, 上午 / 下午 clamps), PageUp / PageDown (one screenful, 4 options here), or Home / End (first / last logical option) changes the time with an instantaneous snap, and 确定 still writes the 24-hour `HH:mm` value. Under reduced motion the perspective tilt and the settle animation are dropped.
- The form rows are 重复 → 内容 → 响铃时长 → 重复响铃次数 → 重复响铃间隔. 内容 sits among the pickers, so a run that looks for the content row last will not find it there.
- 重复 is a single-select sheet closed with 取消; the ring rows are sheets too. Only 内容 opens the text editor.
- An empty 内容 no longer toasts 请输入提醒内容 and has no 提醒内容 dialog: it shows the inline error 此项不能为空。 directly under the 内容 row and sends nothing. A verifier expecting the old dialog will find none; a verifier that does not fill 内容 cannot save.
- With no reminders the journey cannot exercise the row or edit path; report the empty state as observed and record why the row assertions were skipped. Do not create a reminder just to make the journey pass.
- Synthetic mouse taps on swipe-list rows (DeviceListItem, SwipeActionsRow rows) may not fire the row's navigation in an ego drive: the row gains focus but the route stays, while a JS `click()` on the inner button navigates. Drive row opens by URL (a legitimate native entry) or `row.click()` when this happens, and note which kind you used.
- The 新建提醒 button is icon-only; its accessible name is the only stable handle (`loc=role:button[name="新建提醒"]`, or `css:button[aria-label="新建提醒"]`).
- 确定 is a write against a real device, which rings on hardware the user may be wearing. Stop at the filled form.
- `delete-reminder` has a known backend bug (answers success, keeps the row); verify a delete only when the run is explicitly about it, and expect the list to keep the reminder.
- This list is per device: a reminder added on another device does not appear here.
- The page itself does not gate on capability. Device detail hides its 提醒 row when the captured `device-get-detail` carries `reminder_support: false`, but this route still renders for such a device when reached directly.
- A repeat count of 0 renders as 只响一次 everywhere (row and sheet). Below a count of 2 the 重复响铃间隔 chips are disabled and the card dims: a tap does nothing, which is the current design, not a stuck control.
- Swipe delete works like every other row list: the 删除提醒 button exists in the DOM on every row (hidden, pointer-events none) and only becomes tappable once its row is swiped open; the confirm dialog is 取消 / 确认, and 确认 writes `delete-reminder` (remember the known backend bug that keeps the row).
