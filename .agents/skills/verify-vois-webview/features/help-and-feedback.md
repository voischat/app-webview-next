# Help and feedback

The help index lists the static help entries and the two contact paths; the feedback form collects a category and up to 60 characters; the report form collects a problem type and a description.

## Sub-features

- `help-index` shows 手机平台挂后台帮助, 联系我们, 提交反馈, 报告问题.
- `help-guide-open` opens `#/help-guide`.
- `feedback-open` opens `#/feedback`; `report-open` opens `#/report`.
- `feedback-category` selects one of 通用 / 聊天 / 设备 / 设计 / 连接 / 账户; the first category is preselected.
- `feedback-cap` limits the description with a 60-character `maxlength` and shows a live `n/60` counter. A value set beyond 60 (a programmatic fill bypasses `maxlength`) shows the counter as typed and, on blur or submit, the validation error 描述最多 60 个字符。 and blocks the submit.
- `feedback-result` shows validation errors in reserved `role="alert"` slots, a failed submit inline in the footer, and a successful submit opens a result modal whose close sends `close-page`.

## How to get to it (user POV)

- Home → 帮助中心 (`#/help`).
- Open `#/help`, `#/help-guide`, `#/feedback`, or `#/report` directly.

## Driving it with ego-browser

Preconditions:

- `node .pi/skills/verify-vois-webview/scripts/doctor.mjs` exits 0.
- Neither form may be submitted: both write to the real backend for the debug account.

- **Help index.** Run `await page.goto("http://localhost:3021/#/help")`. The header reads 帮助 and `main` shows 手机平台挂后台帮助 under a heading, 联系我们, and the buttons 提交反馈 and 报告问题.
- **Help guide.** Choose 手机平台挂后台帮助. The URL becomes `#/help-guide` and the header reads 手机平台挂后台帮助.
- **Feedback form.** Return to `#/help` and choose 提交反馈. The URL becomes `#/feedback`; the screen shows the headings 类别 and 您的反馈, six category buttons, `css:textarea[placeholder="告诉我们您的想法。"]`, the counter `0/60`, and 提交.
- **Category.** Choose 设备. That button's class list contains `chip-selected` and the previously selected one carries `chip-unselected`; 通用 is the default. The counter does not change.
- **Cap.** Type or paste past 60 characters, for example `page.fill('css:textarea[placeholder="告诉我们您的想法。"]', 'x'.repeat(120))`. A real typing path stops at 60 (`textarea.value.length` is 60 and the counter reads `60/60`); a programmatic `page.fill` can bypass `maxlength`, leaving `textarea.value.length` at 120 and the counter at `120/60` — blurring the field then shows the `role="alert"` 描述最多 60 个字符。 and the submit is blocked. Record which path produced the number.
- **Report form.** Return to `#/help` and choose 报告问题. The URL becomes `#/report`; the headings read 问题类型 and 发生了什么问题？ with the counter `0/60` and the button 报告.
- **Proof.** Write `apps/website/.tmp/verify/help-and-feedback/help.aria.txt`, `feedback.aria.txt`, `feedback.png`, and `cap.json` holding `{ "typed": 120, "accepted": 60, "counter": "60/60" }` for a real typing path (or the observed pair for a fill). No submit means no write event is expected; say so in the run notes instead of implying success.

## Gotchas

- The description is not required, so an empty textbox still validates: 提交 / 报告 with empty content would POST and is a write. A read-only run never submits, regardless of the button's enabled state.
- The selected category is expressed by `chip-selected` / `chip-unselected` classes, not `aria-pressed`; there is no ARIA selected state to assert.
- The counter is a separate node from the textbox and renders the raw value length: without JS truncation it can read above 60 when a value was injected programmatically; the schema rejects anything over 60 on blur/submit.
- Validation errors sit in reserved `role="alert"` slots (an empty slot still occupies height), and a failed validate scrolls the first alert into view — smooth unless the user prefers reduced motion.
- `#/help-guide` renders its article inside a cross-origin iframe at `https://api.voischat.cn/help/background/?…` (built from the `lang` / `device-type` page params), and the page has no `<main>`: read the header for the screen title, and prove the article with a screenshot plus the iframe src — `body.innerText` does not cross iframes (on the adb path it reads ~22 characters).
- The shared browser profile carries a translation extension whose toolbar (扇贝翻译, 选区翻译, 高亮单词, 语境测词, 禅模式, 自定义工具栏) appears in every snapshot. Ignore those nodes.
