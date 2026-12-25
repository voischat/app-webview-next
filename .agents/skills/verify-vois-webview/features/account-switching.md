# Account switching

The home screen lists the accounts saved in this browser, marks the current one, and links to a sign-in page for an external account.

## Sub-features

- `home-accounts` lists saved accounts with nickname, 微喇号, and (for bridge accounts) the App 账号 tag; the 已登录帐号 heading is hidden when the list is empty. Each row is a button that switches the active account — a session write.
- `home-current` marks the account in use with 当前帐号. A row can also read 切换中… while a switch runs, 请重新登录 (disabled) when its session has expired, or show an inline error line under the list when a switch fails.
- `home-nav` holds the root rows: 消息 (`#/chat`), 帮助中心 (`#/help`), 设备管理 (`#/devices`), 翻译设置 (`#/settings`), 功能支持 (`#/feature-support`), and — only in dev or under the debug server — 测试工具 (`#/test-tools`).
- `home-add-entry` links to the sign-in page (dev or debug server only).
- `test-tools` is the 测试工具 page: a 权限测试 link and a 测试群会话 row with the fixed group id 33810. The row sends `open-session` with `session-id` `"33810"` and `session-type` 2, then `close-page` on success; a build without the protocol toasts the upgrade message. The page has no guard of its own — a direct `#/test-tools` load renders it in production too.
- `version-footer` shows the website's release version in a fixed bar at the bottom of every page.
- `login-form` collects 帐号／手机号 (a combobox with a 选择已登录帐号 dropdown when accounts are saved) and 密码 and offers 登录; errors render inline under the password field. In a build without dev/debug (no `import.meta.env.DEV` and not the debug server) the form is replaced by 登录仅限开发或调试模式使用。

## How to get to it (user POV)

- `#/` is the app root: native opens it in debug builds, and it is where the webview lands.
- 添加账号 on the home screen links to `#/login`. Both 添加账号 and 测试工具 render only in dev or under the debug server (`import.meta.env.DEV || isWebviewDebug()`), so production hides them.

## Driving it with ego-browser

Preconditions:

- The account list renders from whatever the browser stored plus `POST /v2/user/get-my-user-info` (real endpoint).
- The shared profile is already signed in as the debug account; do not sign out or switch accounts to make a journey pass.

- **Home account list.** Run `await page.goto("http://localhost:3021/#/")`. The header reads 导航, the section heading 已登录帐号 lists each saved account with `nick`, the 微喇号 (printed without a label), and the App 账号 tag for bridge accounts, and the one in use carries 当前帐号. When the profile is already cached this page makes no call — that is expected, not a missing fetch.
- **Version footer.** On every route, the fixed bar at the bottom of the screen reads `版本 v<version>` (`Version v<version>` in English), where `<version>` is the `version` in `apps/website/package.json`. There is exactly one bar. Its bottom edge equals the viewport bottom, and any fixed page action sits directly above it. A different number means another worktree or an older build is serving the page.
- **Agree with the capture.** When `POST /v2/user/get-my-user-info` appears in the capture, its `responseBody.data.user.id` matches the marked account.
- **Add-account entry.** Run `await page.click('loc=role:link[name="添加账号"]')`. The URL becomes `#/login`, the header reads 登录, and the form shows 帐号／手机号, 密码, and 登录.
- **Test group session.** From `#/`, choose 测试工具 (`loc=role:link[name="测试工具"]`) → the URL becomes `#/test-tools`, with 权限测试 and 测试群会话 / 33810. Click `await page.click('loc=role:button[name*="测试群会话"]')`. The capture gains a `bridge` `send` event with `protocol: "open-session"` and data `{"session-id":"33810","session-type":2}`, then a `close-page` send when the shim answers success. The DevServer shim opens nothing and the browser page stays; that is not native proof.
- **Form only.** The form makes no call until 登录 is chosen; filling the fields is a safe observation.
- **Proof.** Write `apps/website/.tmp/verify/account-switching/mode-R/home.aria.txt`, `home.png`, `login.aria.txt` with the account nickname only — never the token, the password field's value, or the full `user_num` if the run notes are shared outside the machine.

## Gotchas

- Every saved-account row on `#/` is a switch button, and switching is a session write (it re-signs the account on the TCP gateway). A read-only run reads the rows but never clicks them; only 添加账号 navigates.
- Signing in is a session write: it re-signs the account on the TCP gateway and changes which account the page serves. Do not submit the login form during verification; the form's fields and the home list are what a read-only run can prove.
- The saved-account list lives in browser storage, not in an API response, so a fresh profile shows fewer accounts and the list is not reproducible across machines.
- Account tokens are tab-scoped (`sessionStorage`), so a new tab can be signed out while this one is signed in. Do not "fix" that by clearing storage.
- The 添加账号 link is dev/debug-only; its absence in a production build is correct behaviour, not a regression.
- The 测试工具 row is also dev/debug-only, but `#/test-tools` itself has no guard: a direct URL renders 权限测试 and 测试群会话 even in production. The fixed group id is a QA fixture, not product data.
- The Vue DevTools toggle sits over the version footer on the DevServer. Hide `__vue-devtools-container__` before a screenshot; a production build has no such overlay.
