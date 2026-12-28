# Report

Reporting a user or a group shows the same reason list and note field; native launches each page with the target in the URL.

## Sub-features

- `report-user` collects a reason and a note for a user (`#/report-user?id=<id>`).
- `report-group` does the same for a group (`#/report-group?id=<id>`).
- `report-reason` picks one of 色情内容 / 虚假信息 / 垃圾营销 / 人身攻击 / 违法内容 / 有害内容 / 欺诈 / 宣扬仇恨 / 其他 as hidden radio inputs inside labelled rows (`input[type=radio][name=reason]`, role radio); 色情内容 is preselected on load.
- `report-submit` sends the report. The note is required (since 2026-12-28, same as the feedback form): an empty or whitespace-only 备注 blocks the submit on blur/submit with `role="alert"` 此项不能为空。 under the textarea and sends no request. Without a numeric `id` query, 提交 shows the footer `role="alert"` 举报对象无效。 and sends no request — with an empty note too, both alerts render and the scroll lands on the textarea alert first, so assert the footer alert by its text.
- `report-note-cap` gives 备注 a 60-character `maxlength` (no counter); a longer programmatic value fails validation with 描述最多 60 个字符。.

## How to get to it (user POV)

- Native launch URLs, documented in `docs/native/android/v5.0.4+504/entry-points.md`: profile → `/report-user` with `id`, session/member info → `/report-user` with `id`, group info → `/report-group` with `id`.
- In-app link: a contact's detail page (`#/devices/<id>/contacts/<contactId>`) has a 举报 link to `#/report-user?id=<contact user_id>`. No in-app link reaches `#/report-group`.

## Driving it with ego-browser

Preconditions:

- Backend-independent for the form itself: both pages render with no call of their own.
- Do not submit; 提交 writes a report against a real account.

- **User report.** Run `await page.goto("http://localhost:3021/#/report-user?id=<id>")`. The header reads 举报用户, `main` shows the legend 选择举报原因, the nine reason options, a 备注 field (`#report-remark`), and 提交.
- **Group report.** Run `await page.goto("http://localhost:3021/#/report-group?id=<id>")`. The header reads 举报群组; the body is otherwise the same.
- **Reason.** On load 色情内容 is checked. Choose another, for example `await page.click('loc=role:radio[name="垃圾营销"]')`. The chosen option shows its selected state (`bg-surface-selected` on its row) and the rest stay unselected.
- **Note.** Fill 备注 and read it back; the field carries `maxlength="60"` like the feedback form but shows no counter. Blurring the empty 备注 shows `role="alert"` 此项不能为空。 under the textarea; a whitespace-only value fails the same way.
- **Proof.** Write `apps/website/.tmp/verify/report/report-user.aria.txt`, `report-group.aria.txt`, and `reason.json` with `{ options: 9, selected: "垃圾营销" }`. No submit means no write event is expected; say so rather than implying a successful report.

## Gotchas

- The two pages are nearly identical; the header is what tells them apart. A recipe that only checks the reason list passes against either one.
- The `id` query decides the target. A bare `#/report-user` still renders the form, and pressing 提交 shows the footer alert 举报对象无效。 with no request — with an empty note it also shows the textarea's 此项不能为空。 and the first-alert scroll targets that one, so assert the footer alert by its text (a bare `role="alert"` query now finds two). Pick the target by the URL, not by the button's state.
- The note is required now: without content no report request goes out, so clicking 提交 on a bare or empty-note form is safe to observe read-only.
- The reason options are radio inputs, not buttons (`loc=role:button[name="垃圾营销"]` finds nothing); the first reason 色情内容 is checked before any click.
- 提交 submits a report about a real account or group. Treat it as a write, and verify only the form.
- The feedback form at `#/feedback` is a different page with a different reason list; see [help-and-feedback](./help-and-feedback.md).
