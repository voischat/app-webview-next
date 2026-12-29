# Translation settings

Translation settings lists the friends, groups, and devices an account can translate for, each with its configured language pair, and opens the per-target editors — including the multi-language editor native launches directly.

## Sub-features

- `settings-index` offers 好友翻译设置, 群组翻译设置, 设备翻译设置.
- `friends-list` lists friends with `nick`, 微喇号, and a status column: 关闭 (`state` 0), 中英互译 (`skill` 1), the `source → target` language pair, or 中英翻译 / 多语言翻译 when there is no pair.
- `friend-detail` edits one friend's mode: 关闭 / 中英互译 / 中英翻译 / 多语言翻译. The three fixed modes save in place; 多语言翻译 is a link to the multi-language editor carrying the same target. A group's detail also links to its 群成员 settings.
- `groups-list` lists translation-enabled groups, or 暂无群组。.
- `group-members-settings` lists a group's members with their language pairs.
- `devices-list` lists smart devices with their name and `product · IMEI <imei>`; each row is a button that opens that device account's friends list (`#/settings/friends?name=<device name>` with the device's account context).
- `multi-translation` edits a target's source/target languages in the multi-language mode; its 搜索语言 field filters the 全部语言 list as the user types, the field shows a 清除搜索 button while it holds text (clicking it empties the query without submitting), and Enter or the 搜索 action closes the keyboard so the result is visible. A 回到顶部 FAB appears once the page scrolls past 600px, and a friend target refetches its membership when the tab becomes visible again.

## How to get to it (user POV)

- Home → 翻译设置 (`#/settings`), then one of the three rows (in-app links).
- Device translation settings → a device row opens that device account's friends list with the page title query `name` set to the device name.
- Native launch URL: `/settings/friends/multi-translation` with `friend-id`, `friend-type`, and `friend-skill` — the only entry point in `docs/native/android/v5.0.4+504/entry-points.md` with an observed release value. The engine source follows the type: a friend target (`friend-type` absent or not `2`) reads the account's membership, while an AI target (`friend-type=2`) reads `friend-skill` (`3` Google, `4` Qwen, `0` a legacy off row that edits as Google). A group variant exists at `/settings/groups/multi-translation` with `group-*` params.
- Open `#/settings/friends`, `#/settings/groups`, `#/settings/devices` directly; a friend detail is `#/settings/friends/<user_id>?name=<name>` and a group detail `#/settings/groups/<group_id>?name=<name>` (the header reads the `name` query or falls back to 翻译设置).

## Driving it with ego-browser

Preconditions:

- `node .pi/skills/verify-vois-webview/scripts/doctor.mjs` exits 0.
- Every `account/translate/*` call answers from the real API.
- For the friends journey, the captured response must hold at least one friend.

- **Open the index.** Run `await page.goto("http://localhost:3021/#/settings")`. Three rows appear: 好友翻译设置, 群组翻译设置, 设备翻译设置.
- **Friends.** Choose 好友翻译设置. The capture gains `POST /v2/account/translate/get-friends` with `errcode: 0`, and each row's text contains that friend's `nick`, `user_num`, and the status column (关闭, 中英互译, `source → target`, or 中英翻译 / 多语言翻译). Above 60 rows the list virtualizes (only the visible rows plus `aria-hidden` spacer rows render).
- **Agree with the capture.** The visible rows match the front of `responseBody.data.friends` — the row count equals its length only while the list is below the virtualization threshold.
- **Friend detail.** Choose a friend row. The URL becomes `#/settings/friends/<user_id>?name=<name>`, the header is the `name` query value (fallback 翻译设置), and `main` shows 微喇号 with the `user_num`, then the mode options 关闭 / 中英互译 / 中英翻译 / 多语言翻译 (the last one is a link into the multi-language editor). The capture gains `POST /v2/account/translate/get-friend`.
- **Groups.** Return to `#/settings` and choose 群组翻译设置 (`POST /v2/account/translate/get-groups`). `main` reads 暂无群组。 when the response holds zero groups, and rows otherwise.
- **Group members.** Run `await page.goto("http://localhost:3021/#/settings/groups/<groupId>/members")`. The header reads 群成员翻译设置 and the capture gains `POST /v2/account/translate/get-group-members`; when the account does not own the group, `main` shows 您不是群主, which is the observed state.
- **Devices.** Choose 设备翻译设置 (`POST /v2/account/get-smart-devices`); each row is a button showing the device name and `product · IMEI <imei>` (model only, or IMEI only, when one is missing), and choosing it opens `#/settings/friends` with `?name=<device name>`.
- **Multi-translation, unsupported account.** Run `await page.goto("http://localhost:3021/#/settings/friends/multi-translation?friend-id=<id>")` as an account whose `POST /v2/account/translate/get-membership` returns `data.membership.skill` of `null` or a value other than `3`/`4`. `main` reads 暂不支持该翻译模式, the footer is hidden, and no `get-friend` or `get-countries-lang` call is made. With no `friend-id`, it reads 未找到该会话。 with a 重试 action.
- **Multi-translation, membership engine.** Use a friend target (`friend-id` with no `friend-type`, or any value other than `2`) from an account whose `POST /v2/account/translate/get-membership` returns `data.membership.skill` of `3` (Google) or `4` (Qwen): `await page.goto("http://localhost:3021/#/settings/friends/multi-translation?friend-id=<user_id>")`. The capture gains `POST /v2/account/translate/get-membership` with `body: { user_id }`, then `get-countries-lang` with `body: { skill: 3 }` or `{ skill: 4 }`. The header reads 翻译设置, the target's `nick` and 微喇号 render, and 源语言 / 目标语言 show the stored pair above the 全部语言 list. A `friend-skill` in the URL changes nothing on this path. The 106 integration backend flips the returned skill between 3 and 4 on every call for testing, so consecutive visits alternate between the 140-language and 29-language lists; a pair with a code the new list lacks resets to Chinese-English on the next load, while a pair both lists support is kept.
- **Multi-translation, AI engine.** AI targets take the engine from the query: `await page.goto("http://localhost:3021/#/settings/friends/multi-translation?friend-id=<user_id>&friend-type=2&friend-skill=3")` (or `4`). The capture gains `get-countries-lang` with `body: { skill: 3 }` or `{ skill: 4 }` and **no** `get-membership` call. The header reads 互译设置 (the AI-translator title), and the enable toggle is absent. The same URL without `friend-skill`, or with a non-multi value (`1`, `2`, `5`), renders 暂不支持该翻译模式 and skips the target and language calls. `friend-skill=0` is a legacy off row and edits as Google (`skill: 3`).
- **Enable from off.** On a membership-engine friend target whose stored `state` is `0`, toggle the `role="switch"` control named 启用翻译 (the row's text label is not clickable). The capture's `change-friend` body holds `state: 1`, the membership `skill`, `source: "zh-CN"`, and `target: "en-US"`. It never restores the pair stored on the off row. Toggling 启用翻译 off again sends `state: 0` with no `source`/`target`. An AI target hides the toggle, so the footer's 完成 is the only save there.
- **Back to top.** On the multi-translation page scroll past 600px: a floating `回到顶部` button appears bottom-right above the footer; clicking it scrolls to the top (smooth, or instant under reduced motion).
- **Language search.** Fill the 搜索语言 field (`page.fill('loc=css:input[name="translation-language-search"]', "日语")`): the list narrows to the matching rows while the field keeps focus. Press Enter (`page.press(<the same selector>, "Enter")`) or choose 搜索 (`page.click('loc=role:button[name="搜索"]')`): `document.activeElement` becomes `body` and the narrowed list stays, which is what retracts the phone keyboard over the result.
- **Proof.** Write `apps/website/.tmp/verify/translation-settings/mode-R/friends.aria.txt`, `.png`, `multi.aria.txt`, and `agreement.json` with `{ friends: N, apiFriends: N, userNum: "<num>", pair: "<src> → <tgt>" }`. Record which of groups/devices the run covered.

## Gotchas

- **`friend-id` is the friend's `user_id` (194343), not the 微喇号 shown on screen (10300097).** The wrong id renders 权限受限, which reads like a permission problem and is really a wrong parameter. Same for groups: `group-id` is the `group_id`, not the 群号.
- Rows on the friends list are buttons, not links; an `a[href]` assertion finds nothing.
- The status column is not always a language pair: a disabled row reads 关闭, a `skill: 1` row reads 中英互译, and a row with no stored pair reads 中英翻译 or 多语言翻译.
- Above 60 rows the friends list virtualizes: only the visible window renders, with `aria-hidden` spacer rows, so a full-DOM row count is smaller than the API length. Compare the visible rows and the captured list, not a raw count.
- 暂无群组。 is data-dependent: assert it only when the captured response returns zero groups, and assert rows when it does not.
- Multi-translation is the one page native launches with parameters, so `friend-id`, `friend-type`, and `friend-skill` are part of the contract. A friend target ignores `friend-skill`; an AI target (`friend-type=2`) requires it and shows the tip without one.
- A friend target's engine comes from `get-membership` (`3` Google, `4` Qwen). The call needs `body: { user_id }`; without it the 106 backend answers `errcode: 20 参数错误`. An account with no multi-language entitlement renders 暂不支持该翻译模式; the target and language calls are skipped. An AI target skips membership entirely and takes `friend-skill` (`3`, `4`, or legacy `0` as Google).
- Turning translation off writes `state: 0` without `source`/`target`, and turning it back on saves 中译英 (`zh-CN` -> `en-US`). The previous pair is never cached across an off/on cycle.
- 启用翻译 is a switch (`role="switch"`, aria-label 启用翻译); clicking the label text does not toggle it. Language names come from `Intl.DisplayNames` for the app display locale, falling back to the bundled English names and then the raw code. The debug bridge returns `lang: zh-CN`, so the screens render Simplified Chinese.
- The 全部语言 list is long and rendered from `get-countries-lang`; assert the current pair, not the list length.
- A desktop run cannot show the phone keyboard, so the proof is focus: after Enter or 搜索, `document.activeElement` is `body` rather than the field. Every search field in the app behaves this way, so the same two commands prove the device-page filters too.
- The group-members modal's 搜索语言 field needs an account that owns a translation-enabled group, which the fixed debug account does not have. On a friend's detail page the pickers are disabled by design and never open.
- The device-page filters (添加群组 filter, 从通讯录添加, 添加微喇联系人, 群成员 search) narrow their lists live; Enter or 搜索 only closes the keyboard. 群成员 also shows a 清除搜索 action inside the field while it holds text.
