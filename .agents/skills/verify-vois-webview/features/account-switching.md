# Account switching

The home screen lists the accounts saved in this browser, marks the current one, and links to a sign-in page for an external account.

## Sub-features

- `home-accounts` lists saved accounts with nickname, 微喇号, and account type.
- `home-current` marks the account in use with 当前帐号.
- `home-add-entry` links to the sign-in page.
- `home-remove` puts a trash button (`aria-label="移除帐号"`) on every saved row except the current one; it opens a dialog titled 移除帐号 with the body 确定移除「{name}」的登录记录吗？ and 取消 / 移除帐号. Confirming calls `forgetAccount` (client-local, no `/v2` call): the row disappears, the toast reads 已移除帐号, and the account is dropped from the saved credentials, the tab's cached sessions, and the login page's account suggestions.
- `home-test-group-session` is a debug-only test row labelled 测试群会话 with the fixed group id 33810. It sends `open-session` with `session-id` `"33810"` and `session-type` 2, then `close-page` on success; a build without the protocol toasts the upgrade message.
- `version-footer` shows the website's release version in a fixed bar at the bottom of every page.
- `login-form` collects 帐号／手机号 and 密码 and offers 登录.

## How to get to it (user POV)

- `#/` is the app root: native opens it in debug builds, and it is where the webview lands.
- 添加账号 on the home screen links to `#/login`. The link only renders in dev or under the debug server (`import.meta.env.DEV || isWebviewDebug()`), so production hides it.

## Driving it with ego-browser

Preconditions:

- The account list renders from whatever the browser stored plus `POST /v2/user/get-my-user-info` (real endpoint).
- The shared profile is already signed in as the debug account; do not sign out or switch accounts to make a journey pass.

- **Home account list.** Run `await page.goto("http://localhost:3021/#/")`. The header reads 导航, the section heading 已登录帐号 lists each saved account with `nick`, `user_num` and the App 账号 tag, and the one in use carries 当前帐号. When the profile is already cached this page makes no call — that is expected, not a missing fetch.
- **Version footer.** On every route, the fixed bar at the bottom of the screen reads `版本 v<version>` (`Version v<version>` in English), where `<version>` is the `version` in `apps/website/package.json`. There is exactly one bar. Its bottom edge equals the viewport bottom, and any fixed page action sits directly above it. A different number means another worktree or an older build is serving the page.
- **Agree with the capture.** When `POST /v2/user/get-my-user-info` appears in the capture, its `responseBody.data` user id matches the marked account.
- **Add-account entry.** Run `await page.click('loc=role:link[name="添加账号"]')`. The URL becomes `#/login`, the header reads 登录, and the form shows 帐号／手机号, 密码, and 登录.
- **Remove a saved account (read-only stop).** On the home list the current row carries 当前帐号 and no trash button; every other row carries one (`loc=role:button[name="移除帐号"]`). Tapping it opens a dialog titled 移除帐号 with the body 确定移除「{name}」的登录记录吗？ and 取消 / 移除帐号; 取消 closes it and leaves the row. Confirming is a real removal (client-local only — no `/v2` request): the dialog closes, the toast reads 已移除帐号, the row is gone, and a later `/login` no longer suggests that account. When the shared profile holds only the current account, no trash button renders — that is the guard, not a missing feature.
- **Test group session.** The debug-only row 测试群会话 / 33810 sits after 权限测试. Click `await page.click('loc=role:button[name*="测试群会话"]')`. The capture gains a `bridge` `send` event with `protocol: "open-session"` and data `{"session-id":"33810","session-type":2}`, then a `close-page` send when the shim answers success. The DevServer shim opens nothing and the browser page stays; that is not native proof.
- **Form only.** The form makes no call until 登录 is chosen; filling the fields is a safe observation.
- **Proof.** Write `apps/website/.tmp/verify/account-switching/mode-R/home.aria.txt`, `home.png`, `login.aria.txt` with the account nickname only — never the token, the password field's value, or the full `user_num` if the run notes are shared outside the machine.

## Gotchas

- Signing in is a session write: it re-signs the account on the TCP gateway and changes which account the page serves. Do not submit the login form during verification; the form's fields and the home list are what a read-only run can prove.
- The saved-account list lives in browser storage, not in an API response, so a fresh profile shows fewer accounts and the list is not reproducible across machines.
- 移除帐号 is client-local cleanup: the capture gains no network call when an account is removed, and the current account cannot be removed from the UI (its row carries no trash button). Removing another account also drops its cached tab sessions and the login page's suggestion entry, so it can only return through a fresh sign-in.
- Account tokens are tab-scoped (`sessionStorage`), so a new tab can be signed out while this one is signed in. Do not "fix" that by clearing storage.
- The 添加账号 link is dev/debug-only; its absence in a production build is correct behaviour, not a regression.
- The 测试群会话 row is also dev/debug-only. Its absence in production is correct; the fixed group id is a QA fixture, not product data.
- The Vue DevTools toggle sits over the version footer on the DevServer. Hide `__vue-devtools-container__` before a screenshot; a production build has no such overlay.
