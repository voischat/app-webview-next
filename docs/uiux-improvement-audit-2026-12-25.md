# UI/UX improvement audit (2026-12-25)

Read-only audit of `apps/website` at commit `d594a4b` (branch `uiux-improvement-audit`). No source files were changed.

- **Goal:** find what we can improve for UI/UX across the VoiS WebView app.
- **Method:** 18 file-disjoint slices, one worker each, static code review anchored to `file:line`. Workers read `CLAUDE.md`, `docs/uiux-alignment-plan.md`, the `verify-vois-webview/features/` behavior maps, and the four recent UI/UX commits (`e8ad9dd`, `57c93f4`, `c68b642`, `d594a4b`) so settled decisions are not re-reported.
- **Models:** 6 slices ran on Sonnet (the pstack `swarm workers` rule) before the provider's WorkBuddy account returned 401. The remaining 12, plus 2 relaunches, ran on GLM-5.3-Flash (`auto/glm-5.3-flash[1m]`, effort high) through the magpie provider. All 18 slices returned.
- **Main-thread checks:** the heaviest P1 claims were spot-checked against the code. One claim was refuted, one was downgraded, and several pixel values were corrected (see [Refuted, corrected, and stale](#refuted-corrected-and-stale)). Remaining findings are static-audit claims with the confidence each worker gave; none were runtime-verified in a browser or device.
- **Numbers:** root font size is 18px (`apps/website/src/styles/base.css:76`), so rem utilities are 1.125x the 16px Tailwind values. `h-9` = 40.5px, `h-10` = 45px, `h-11` = 49.5px, `h-14` / `min-h-14` = 63px, `min-h-15` = 67.5px, `p-4` = 18px, `w-5` = 22.5px, `h-50` = 225px, `w-40` = 180px, `max-w-sm` = 432px. Percentages in this doc are computed on that base unless stated.

## Top recommendations

Ranked by user impact against effort. Each one is a small, reversible change.

1. **Restore the draft when a chat send fails.** `session.vue:310-320` clears `draft` before `await send.sendText(text)` and only toasts on `'failed'`. Put the text back (prepend if the user already typed). Data loss in the core flow. Effort S.
2. **Disable modal Cancel while a mutation is in flight.** `BaseModal.vue:46-62` always emits `cancel`; `dismissible` only reaches the backdrop. Cancel during unbind still runs `confirmUnbind` (`[id].vue:180-203`), shows 设备已解绑, and calls `goBack()`. Same shape in `FieldEditModal` and `ImageCropper` (`ImageCropper.vue:55-59,77-83` has no busy state and stays dismissible mid-encode). Add a `loading` prop, disable Cancel, give the cropper busy text. Effort S.
3. **Wire `--keyboard-inset` to `visualViewport`.** `base.css:97` and `ToastHost.vue:14` read it; nothing sets it (`AppLayout.vue:22-29` only syncs `--app-height` from `window.innerHeight`). On iOS WKWebView and Android adjustPan, dialog inputs and toasts stay under the keyboard. Compute `innerHeight - vv.height - vv.offsetTop` on `visualViewport` resize/scroll. Effort S-M.
4. **Keep a paying indicator when the 支付中 modal is hidden.** `recharge.vue:42,97-98,180-184` sets `payingHidden` on 关闭, then the list stays `busy` (opacity-60, cards disabled) with no spinner until the bridge replies or the 120s deadline. Show a small persistent inline bar or spinner on the paying card, and restore the modal on tap. Effort S.
5. **Give the map error state a retry.** `MapCanvas.vue:730-732` sets `error` once; `:954-959` renders text only. `loadAMap` already resets `loadingPromise` (`useAMap.ts:190-192`). Extract init, add 重试. Effort S.
6. **Guard debug-only routes in production.** `main.ts:28-31` only redirects device entry targets. `/qrcode-scan` (20 hardcoded UUIDs and activation deep links, `qrcode-scan.vue:7-32`), `/playground` (external iframe, `playground.vue:14-16`), `/test-tools`, `/permission-test` are reachable by URL in production. Redirect them to `/` unless `import.meta.env.DEV || isWebviewDebug()`. Effort S.
7. **Fix primary-action contrast.** `--color-primary #54b893` with white text is 2.42:1 (`base.css:8-9`), below WCAG AA for the 16px `text-header` labels on `btn-primary`, modal confirm, `chip-selected`, success toast, and chat send. Keep brand green for fills elsewhere; add `--color-primary-strong` (about `#0e7a58`, 5.3:1) for filled text surfaces. Darken `--color-promo` on light backgrounds (`#ec8000` = 2.74:1, `base.css:26`). Effort M.
8. **Add the dark-theme `--color-danger-soft` pair.** `base.css:16-17` defines it; the `.dark` block (`:41-63`) overrides warning but not danger. Every destructive confirm renders a near-white `#fef3f3` slab in dark mode (`BaseModal.vue:58`, `ResultModal.vue:37`, `Tag.vue:12`, `VerificationCodeInput.vue:180`). Effort S.
9. **Reset `-webkit-tap-highlight-color` globally.** `base.css:80-91` sets touch-action, user-select, and touch-callout but not tap-highlight; `rg tap-highlight` finds nothing. Native gray flashes stack on every `active:` press tint on older WebViews. Effort S.
10. **Stop blurring every list row at once.** `base.css:239-242` applies the `list-item-reveal` keyframe (with `filter: blur(4px)`, `:228`) to every child; `useListReveal.ts:40` only caps delay. `chat/index.vue:144` renders the full session list, so 50-100+ rows repaint through blur on first load. Gate to the first ~12 rows or drop the blur. Effort S.
11. **Map query errors through `userErrorMessage`.** `QueryState.vue:21,37` renders `error.message`; `api/client.ts:88` rethrows fetch errors unwrapped, so offline shows "Failed to fetch" on a Chinese UI. Mutations already use `utils/user-error.ts:3-5`. Also replace hardcoded zh-CN errors thrown from `bridge/client.ts:21+`, `useAccounts.ts:57`, `auth/index.ts:13`, `useAccountProfile.ts:52`, `api/device.ts:975,984`, and the raw `'不是好友'` check in `add-friend.vue:78` with codes translated at display. Effort S-M.
12. **Add focus-visible to list rows and a global token.** `DeviceListItem.vue:46-48`, the 输入配对码 link (`devices/index.vue:50`), and settings rows (`settings/devices.vue:79`) have no focus ring, while the header action on the same page does. `base.css` has no `:focus-visible` rule; rings are hand-written in a few components. Add one global outline token and remove repeats. Effort S.
13. **Expose selection state to assistive tech.** Member picker rows and 全选 (`members/add.vue:139-161,172-180`), report category chips (`CategoryReportForm.vue:105-117`), and account rows (`SavedLoginAccounts.vue:83`, `aria-pressed` instead of `aria-current`) have visual-only selection. SOS delete buttons all share one label (`emergency-contacts/index.vue:210-211`) even though `removalLabel` exists at `:109-112`. Effort S.
14. **Give chat touch-only controls a keyboard path.** Session delete is a 500ms pointer hold only (`ChatSessionRow.vue:47-65`); PTT is pointerdown/up only (`ChatComposer.vue:109-130`); the scroll-to-bottom button is announced as 回到顶部 (`session.vue:430-434`). Add a sibling trash button, Space/Enter handlers, and `chat.backToBottom`. Effort S-M.
15. **Make search fields consistent.** Five `SearchField` usages omit `clearable` (contacts `add.vue:165`, `search.vue:105`, `add-friend.vue:88`, `LanguagePickerDrawer.vue:100`, `TranslationMultiPage.vue:403`) while the native cancel button is removed by preflight. `SearchField.vue:68-74` always renders 搜索, but `members/index.vue:80` and `members/add.vue:121` filter live and never pass `@submit`, so the button does nothing. Effort S.
16. **Raise the 40.5px icon controls to 44px and fix the range slider on Chrome 70.** `h-9 w-9` controls: SearchField clear (`SearchField.vue:61`), fence ± (`FenceTabContent.vue:28,51`), SOS delete (`emergency-contacts/index.vue:210`), copy IMEI (`devices/[id].vue:337`). `FenceTabContent.vue:43` uses `accent-primary` (`accent-color`, Chrome 93+), so the radius slider falls back to engine gray on the Chrome 70 floor. Effort S-M.
17. **Let saved accounts be removed.** `SavedLoginAccounts.vue:55-66,84` only switches; `useAccounts.ts:50-61` and `useAccountRegistry.ts:52-58` only remember. Expired rows are permanently disabled and the store silently caps at 20 (`useAccounts.ts:41`). Add `forgetAccount(key)` and a row action with confirmation. Effort M.
18. **Fix destructive-confirm copy.** Unbind shows 保存中… (`[id].vue:551`), reminder delete shows 保存中… (`[reminderId].vue:516`); `device.saving` is 保存中…. Add per-action keys or disable 确定 while loading. Effort S.

## Findings by slice

Severity labels come from the workers: P0 none were reported; P1 is noticeable friction, broken feedback, or an accessibility gap; P2 is polish. Duplicates across slices are noted where they appear.

### W1 App shell, navigation chrome, overlays, global styles

Verdict: solid; gaps are one consumed-but-never-set variable, tight header title space at 320px, and polish.

1. **[P1] `--keyboard-inset` is consumed but never set.** `base.css:97`, `ToastHost.vue:14`; no setter; `AppLayout.vue:27-29` only syncs `--app-height`. (Duplicate of W18 #2.)
2. **[P1] PageHeader title gets ~4 CJK characters at 320px when an action is present.** `PageHeader.vue:50` left lane `w-24` (108px), `:77` right lane `min-w-[6rem]` (108px), leaving ~86px for `text-title-compact` (20.25px). Make the action lane content-sized (`min-w-0`).
3. **[P2] No global `:focus-visible` token.** Rings exist only in `BaseModal.vue:48,55-59` and `PageHeader.vue:104,116,123`; `btn-primary` (`uno.config.ts:113-114`), back button, `nav-item`, `fab` fall back to the UA outline.
4. **[P2] Toast pill can overflow at 320px on long tokens.** `ToastHost.vue:17` `max-w-sm` = 432px inside a 284px `inset-x-4` region; `break-words` does not shrink min-content. Add `max-w-full`.
5. **[P2] Error toasts dismiss as fast as success.** `useToast.ts:10` uses one 3000ms default for every type. Use about 6000ms for `error`.
6. **[P2] Collapsed/hidden BaseDrawer content is `aria-hidden` but focusable.** `BaseDrawer.vue:144-146`; Chrome 70 has no `inert`. Gate with delayed `visibility: hidden`, or drop `aria-hidden` for the collapsed peek.
- Dead tokens: `z-drawer` / `z-drawer-content` (`uno.config.ts:133-134`) are unused; `BaseDrawer` and `VersionFooter` hard-code `z-20`.

### W2 Device list, bind, list primitives

Verdict: solid after `e8ad9dd` / `57c93f4`; remaining are a11y polish and one pattern drift.

1. **[P1] List rows have no keyboard focus indicator.** `DeviceListItem.vue:46-48`, `devices/index.vue:50`, `settings/devices.vue:79`; the header action at `devices/index.vue:37` has one.
2. **[P2] `settings/devices` rows diverge from `DeviceListItem`.** `settings/devices.vue:76-80`: `li.card p-4` wraps an inner button, so the 18px padding ring is untappable, and press uses scale instead of the row tint. Collapse to one full-card button. No in-app link to `/settings/devices` was found.
3. **[P2] Waiting bind has no in-page escape.** `bind.vue:141-151`: during 等待设备接受… only header back exits (and loses the code); no client timeout after ack. Add 取消 calling the existing `reset()` with the code kept.
4. **[P2] Device-list loading skeleton is silent to screen readers.** `devices/index.vue:66-84` is `aria-hidden` with no status node; `settings/devices.vue:60-62` shows the `role="status"` + sr-only pattern. (Duplicate of W14 #4.)
5. **[P2] Non-digit keystroke deletes a digit in the code boxes.** `VerificationCodeInput.vue:53-58`: stripping non-digits yields `''`, which takes the delete branch and removes the focused digit. Distinguish deletion from insertion.
6. **[P2] Avatar online dot uses raw `bg-blue-500`.** `Avatar.vue:74` instead of the `status-online` token; no dark-mode override, currently no consumer passes `showStatus`.

### W3 Device detail, edit modals, avatar crop, form feedback

Verdict: solid structure; issues cluster around in-flight state and stale error copy.

1. **[P1] Cancel ignores `dismissible` in flight.** `BaseModal.vue:46-51`; `[id].vue:550-552,180-203`; same in `FieldEditModal`. See Top #2.
2. **[P1] Server save error stays pinned while editing.** `FieldEditModal.vue:114` renders `error || props.error`; the watcher at `:54` clears only local `error`; parent `nameError` (`[id].vue:144-148`) is never cleared on input.
3. **[P1] Cropper confirm has no busy state and stays dismissible mid-encode.** `ImageCropper.vue:55-59,77-83`; cancel during `cropImage` can race a resolved `emit('confirm')`, and `onCropConfirmed` (`[id].vue:257-259`) uploads unconditionally.
4. **[P2] Unbind confirm shows 保存中…** `[id].vue:551`. (Duplicate of W6 #3 pattern.)
5. **[P2] Cropper shows a blank white square during EXIF decode.** `ImageCropper.vue:39-41,84-85`; give the frame a muted background or spinner.
6. **[P2] ResultModal success and error differ only by title text and button color.** `ResultModal.vue:34-55`; no icon or `aria-live` difference.

### W4 Location, fence, map canvas

Verdict: state handling, gestures, and accessibility largely solid; one unrecoverable failure path and small legacy/polish items.

1. **[P1] Map load failure is a dead end with no retry.** `MapCanvas.vue:730-732,954-959`; `loadAMap` resets `loadingPromise` (`useAMap.ts:190-192`) but nothing offers a second attempt. See Top #5.
2. **[P2] Camera drifts to the user's own phone when the device has no fix.** `DeviceMapPage.vue:136-144` puts `myMarker` in the `center` chain; every realtime poll creates a new object, `MapCanvas.vue:810-814` redraws overlays, and `:541-545` `setCenter` pans to the phone every 10s, fighting the initial fence fit. Drop `myMarker` from `center`.
3. **[P2] Radius slider is unbranded on Chrome 70.** `FenceTabContent.vue:43` `accent-primary` compiles to `accent-color` (Chrome 93+). Use scoped `appearance: none` + `::-webkit-slider-thumb` with `--color-primary`.
4. **[P2] Radius −/+ buttons are 40.5px touch targets.** `FenceTabContent.vue:26-33,49-56` (`h-9 w-9`; worker said 36px). Grow to `h-11 w-11`.
5. **[P2] Zoom controls have non-localized accessible names.** `MapCanvas.vue:930,938` `aria-label="+"` / `"-"`.
6. **[P2] Cancel in a new-fence draft keeps a stale name error.** `useFenceEditor.ts:218-230` resets errors only inside the stored-fence branch. Hoist `resetErrors()` above the `if`.

### W5 Track, track settings, calendar, point drawer

Verdict: solid with one first-visit feedback gap; polish otherwise.

1. **[P1] Cancelling the auto-opened calendar on first visit leaves an empty day unexplained.** `track.vue:46-48` opens the calendar with `awaitingDate = null`; the empty-toast watch (`:355-368`) requires a matching `awaitingDate`, set only in `confirmDate` (`:372`); cancel is `@cancel="calendarOpen = false"` (`:493`). Show the 暂无轨迹记录 toast once when the calendar closes unconfirmed and the loaded day has zero points.
2. **[P2] First entry shows a bare 加载中… text instead of the map while `track-get` is pending.** `track.vue:424` wraps `MapCanvas` in `QueryState` without `optional`; `QueryState.vue:27-33` replaces the slot. Keep the map mounted and overlay a small loading chip.
3. **[P2] Saving frequency dims every row, including the just-selected one.** `track-setting.vue:100,103`; `disabled:opacity-60` applies while `saving`, muddying the optimistic selection at `:56`. Dim unselected rows only.
4. **[P2] No quick jump to older months.** `TrackCalendarModal.vue:87` heading is passive; only single-step prev/next. Low confidence, effort L; skip unless the pinned `@ui-sdk` Calendar exposes a month/year view.

### W6 Reminders

Verdict: solid post-rewrite; small copy, label, and reactivity gaps in the editor.

1. **[P1] `repeatCount` 0 renders “0次” and 重复响铃间隔 stays active.** `[reminderId].vue:28` (`REPEAT_COUNTS = [0, …]`), `:222-224` (`{n}次`), `:286-299` (interval row enabled when count < 2). Label 0 as 只响一次 and disable/mute the interval row.
2. **[P2] Monthly day sheet reuses the weekday sheet title.** `[reminderId].vue:479` uses `device.reminderCustomDays` (选择重复日期) over 31 number chips; add `device.reminderMonthlyDays`.
3. **[P2] Delete confirmation says 保存中…** `[reminderId].vue:516` (`device.saving`). Use a deleting label or keep 确定 disabled.
4. **[P2] Stale/deleted `reminderId` renders a blank 编辑提醒 form.** `[reminderId].vue:83-98,111-115,338-340`: the watch fills only on a match; otherwise an empty form submits `updateDeviceReminder` and fails only after the request. Render an empty/error branch once status is success.
5. **[P2] Editor row labels and option sheets are non-reactive `t()` results.** `[reminderId].vue:235-306`; `useLangQuery.ts:19` flips the locale at runtime without remount, so `?lang` updates the wheel but not the form rows. Build rows in a `computed`.
6. **[P2] List repeat-rule line wraps instead of truncating.** `reminders/index.vue:86-88`; content line at `:85` has `truncate`, repeat line does not.
7. **[P2] Repeat-rule line is 14px vs native 16sp.** `reminders/index.vue:86` `text-2nd-body`; `docs/uiux-alignment-plan.md:135` marked content/repeat 16px or confirm the H5 hierarchy. Low confidence.

### W7 Chat

Verdict: solid structure; gaps cluster around failure feedback, touch-only gestures, and fixed media cropping.

1. **[P1] Typed message lost when send fails.** `session.vue:310-320`. See Top #1.
2. **[P1] Every image/video bubble center-crops to a fixed box.** `ChatMediaBubble.vue:81` `h-50 w-40 object-cover` (225x180px at the 18px root; worker said 200x160) regardless of aspect; portrait photos lose half their content. Render natural aspect with `max-h-50 max-w-40` and keep the box as a pre-load fallback.
3. **[P1] Session delete is long-press-only.** `ChatSessionRow.vue:47-65`: 500ms pointer hold, no visible hint, no keyboard/SR path. Add a sibling trash button revealed on hover/focus-visible.
4. **[P1] PTT mic has no keyboard activation.** `ChatComposer.vue:109-130`: only `pointerdown/up/leave/cancel`. Add Enter/Space press-and-release handlers.
5. **[P1] Video send path is implemented but unreachable.** `ChatComposer.vue:37-41,135-144` has a hidden `videoInput` and `pick('video')`, `session.vue:330-334` handles `'video'`, but the template only wires `pick('image')` (`:96`) and `pick('file')` (`:104`). Add a control, extend the image input to `image/*,video/*`, or delete the dead path.
6. **[P2] Scroll-to-bottom button announced as 回到顶部.** `session.vue:430-434` uses `nav.backToTop` on a button that scrolls to the bottom. Add `chat.backToBottom`.
7. **[P2] No visual feedback while a session row is being deleted.** `index.vue:55` passes `deleting`; `ChatSessionRow.vue:48` only blocks presses. Reuse the hold overlay or `opacity-50`.
8. **[P2] `readWatermark` never resets when the session thread changes.** `session.vue:161-167,220-227`; unreachable through the current UI, but a direct session-to-session navigation would inherit the old watermark.

### W8 Device-side groups

Verdict: solid and well-instrumented; gaps are selection accessibility, one ungated write entry, and small races.

1. **[P1] Multi-select member rows expose no selection state to assistive tech.** `members/add.vue:139-161` (plain button, aria-hidden radio at `:159`); footer 全选 at `:172-180` has the same pattern. Add `aria-pressed`.
2. **[P1] 添加成员 entry is shown regardless of manage permission.** `members/index.vue:82-88`, `members/add.vue:35-48` have no role check, while `[memberId].vue:47,64-69` gates 移出/转让 behind `canManage`. Confidence med (invite may not be admin-only; behavior is inconsistent either way).
3. **[P2] Dead 搜索 button on live-filter pages.** `SearchField.vue:68-74` always renders submit; `members/index.vue:80` and `members/add.vue:121` filter live and pass no `@submit`; `search.vue:114-119` is the only wired one. See Top #15.
4. **[P2] Cache invalidated after navigation leaves a stale removed-member/exit flash.** `[memberId].vue:102-113` awaits `router.push` then invalidates; `[groupId].vue:187-191` does the same; `members/add.vue:105-108` does invalidate → push correctly.
5. **[P2] First search can present already-joined groups as joinable.** `search.vue:46-50` gates the joined query on a keyword, and `:61-63` `isJoined` falls back to `false` while pending. Enable the joined query on entry (it shares the `['device-management','groups']` cache) or gate the badge slots on success.

### W9 Device contacts, emergency contacts, A–Z rail, search field

Verdict: solid; gaps are picker 全选 semantics, missing clear affordance, and small keyboard/a11y frictions.

1. **[P1] 全选 discards selections outside the current filter.** `contacts/add.vue:130-134` replaces `selectedIds` with `[]` or visible ids; `allSelected` (`:108-112`) is computed over the filtered list. Use set-difference semantics.
2. **[P1] Three contact search fields lack `clearable`.** `add.vue:165-171`, `search.vue:105-111`, `add-friend.vue:88-94`; native cancel is removed by preflight (`uno.config.ts`). See Top #15.
3. **[P1] Phone input promises "next" but Enter does nothing.** `add-phone.vue:87-98` sets `enterkeyhint="next"` with no handler; only the name input handles Enter (`:66-69,113`). Focus the name input on Enter.
4. **[P1] Every SOS delete button announces the same generic label.** `emergency-contacts/index.vue:210-211` uses `emergencyContactRemove` for all rows; `removalLabel` (`:109-112`) exists. Include the contact name/number.
5. **[P2] Row heights drift across sibling contact screens.** `contacts/index.vue:46,53` `min-h-15` (67.5px) vs `emergency-contacts/index.vue:167,175` and `contacts/[contactId].vue:139,152` `min-h-14` (63px). Pick one height.
6. **[P2] A–Z drag shows the bubble but jumps only on release.** `AzIndexRail.vue:39-47,75`; emit on letter change during drag, keep the release behavior.
7. **[P2] Rail floats over the row radio tap zone.** `add.vue:236` rail `fixed right-4` (18px) `w-5` (22.5px) covers x 18-40.5px from the right, where rows place radios inside `px-4`. Move the rail flush or add row `pr-9`.
8. **[P2] Serial invite loop can re-send succeeded invites on retry.** `add.vue:114-121,151-156`: on failure the full selection stays; resubmit repeats already-sent ids. Track succeeded ids and filter them.

### W10 Home, accounts, login, settings hub, QR scan

Verdict: core solid; debug routes leak into production and saved accounts cannot be removed.

1. **[P1] Debug-only routes are reachable by URL in production.** `main.ts:28-31`; `qrcode-scan.vue:7-32` (20 hardcoded UUIDs + activation links), `playground.vue:14-16` (external iframe), `/test-tools`, `/permission-test`. Only the in-app links are gated (`index.vue:9-10`). See Top #6.
2. **[P1] No way to remove a saved or expired account.** `SavedLoginAccounts.vue:55-66,84`; `useAccounts.ts:50-61`; `useAccountRegistry.ts:52-58`; cap at 20 (`useAccounts.ts:41`). See Top #17.
3. **[P1, debug-gated] Login form prefills the first saved account and its password.** `login.vue:36-43`; the page is `DEV || isWebviewDebug()` gated (`login.vue:14`), so the impact is limited to debug use. Remove the preselection or fill only after an explicit pick.
4. **[P2] Account-switch errors show raw/hardcoded text.** `useAccounts.ts:57` throws zh-CN; `SavedLoginAccounts.vue:61-63` renders the raw message while `login.vue:69-72` wraps with `userErrorMessage`. (Duplicate of W17 #1 theme.)
5. **[P2] 账号/帐号 mixed in zh-CN.** `zh-CN.json:91` vs `:82,88,89` and `useAccounts.ts:57`.
6. **[P2] Empty account block reserves ~121.5px before the profile loads.** `SavedLoginAccounts.vue:26-29` `min-h-[6.75rem]`; render a skeleton row instead.
7. **[P2] `aria-pressed` on the current-account switch is semantically wrong.** `SavedLoginAccounts.vue:83`; use `aria-current`.
8. **[P2] Home nav puts 帮助中心 above 设备管理 and 设置.** `index.vue:23-42`; product decision, mark if native order is intentional.

### W11 Translation settings

Verdict: solid; remaining gaps are small lock/clear/polish inconsistencies.

1. **[P1] Translation search fields lack `clearable`.** `LanguagePickerDrawer.vue:100-106`, `TranslationMultiPage.vue:403-410`. See Top #15.
2. **[P2] Save lock is inconsistent.** `TranslationMultiPage.vue:390` swap button uses `saving || !enabled`, but side pills (`:363`), search (`:409`), and language rows (`:425`) only check `!enabled`; `TranslationProfilePage.vue:202-210` multi link has no saving gate while sibling mode buttons (`:221`) do. Taps during save mutate `draft` after the payload was captured; `done()` (`:276`) then drops them.
3. **[P2] Re-enabling translation keeps the stale search query.** `TranslationMultiPage.vue:264-273,194-206`; clear `search` alongside the `step` reset on enable.
4. **[P2] Inactive side pill looks enabled while disabled.** `TranslationMultiPage.vue:357-361`: only the active branch has disabled tokens (from `0b51a59`); add matching disabled tokens to the inactive branch.
5. **[P2] 完成 always re-saves even when nothing changed.** `TranslationMultiPage.vue:275-277,479`; track a `dirty` flag and just `goBack()` when clean.

### W12 Recharge, recharge records, report/feedback, help, feature support, BT activation

Verdict: solid after recent passes; three P1 gaps in payment wait state and report accessibility.

1. **[P1] Hidden paying modal leaves the list silently disabled up to 120s.** `recharge.vue:42,97-98,180-184`; `creatingIccid` (`:109`) is null during paying. See Top #4.
2. **[P1] Report 备注 silently truncates at 60 chars with no counter.** `ReportTargetForm.vue:125-134`; `CategoryReportForm.vue:133-135` shows `{{ length }}/60`. Copy the counter.
3. **[P1] Category chips expose no selection to assistive tech.** `CategoryReportForm.vue:105-117` classes only; add `aria-pressed` or radiogroup/radio.
4. **[P2] Report reason rows have a no-op press state.** `ReportTargetForm.vue:101,105`: `bg-surface-field` with `active:bg-surface-field`. Use `press` or `active:bg-surface-muted`.
5. **[P2] Paying copy sends users to 充值记录 but nothing refreshes it.** `recharge.vue:27-28` refetches only `renew-sim-cards`; records key `['device-management','renew-order-records']` (`recharge-records.vue:25-28`) is never invalidated. Invalidate in `onPaid`.
6. **[P2] User-report success copy breaks punctuation.** `zh-CN.json:540` half-width commas and ASCII `->`. (Duplicate of W17 #4.)
7. **[P2] Help cards use external-link affordance for in-app routes.** `help.vue:26,37,45` `i-ph-arrow-up-right`; use `row-chevron`.
8. **[P2] Both report/feedback forms accept an empty description.** `CategoryReportForm.vue:45-48`, `ReportTargetForm.vue:36-38`; `descriptionSchema` without `required`. Confidence med (may be intentional).

### W13 Accessibility (cross-cutting)

Verdict: core semantics, live regions, reduced motion, and modal handling solid; real gaps are contrast and error association.

1. **[P1] White text on the primary green is 2.42:1.** `base.css:8-9`; hits `btn-primary` (`uno.config.ts:114`), modal confirm (`BaseModal.vue:59`), `chip-selected` (`uno.config.ts:119`), success toast (`ToastHost.vue:18`), chat send (`ChatComposer.vue:83`). Danger red is 4.42:1. See Top #7.
2. **[P2] `text-promo` orange on white is 2.74:1.** `base.css:26`; used for 充值 at `devices/[id].vue:362`.
3. **[P2] Form errors announce but are not tied to inputs.** `FormFieldError.vue:7` has `role="alert"` only; no call site sets `aria-invalid`/`aria-describedby` except `VerificationCodeInput.vue:148`. Add an id prop and wire the main forms.
4. **[P2] Session-expired fullscreen overlay has no dialog semantics.** `QueryState.vue:47-58`; add `role="alertdialog"`, `aria-modal`, focus the close button.
5. **[P2] 40.5px icon hit areas on frequent controls.** `FenceTabContent.vue:28,51`, `SearchField.vue:61`, `devices/[id].vue:337`, `emergency-contacts/index.vue:210` (`h-9 w-9`; worker said 36px). See Top #16.
6. **[P2] Fence stepper aria-labels bypass i18n.** `FenceTabContent.vue:29-30,52-53` hardcode `"-50"`/`"+50"`.

### W14 Loading, empty, error, and async mutation robustness (cross-cutting)

Verdict: robust mutation guards and QueryState coverage; query error copy bypasses the project's error mapping, and two param-driven queries mishandle refetch.

1. **[P1] QueryState renders raw browser error text.** `QueryState.vue:21,37`; `api/client.ts:88` rethrows fetch errors unwrapped, so offline shows "Failed to fetch". Use `userErrorMessage(props.error, t('error.networkError'))`. See Top #11.
2. **[P1] Group search flashes the whole list to loading text on every search.** `groups/search.vue:41-43` no `placeholderData`; `contacts/search.vue:48` keeps stale rows. Add the same option.
3. **[P1] Placeholder-data queries show stale results with no refreshing cue.** `track.vue:71` and `contacts/search.vue:48`; no `isFetching`/`refreshing` usage in either file. Bind a small spinner/dim to `isFetching`.
4. **[P1] Loading skeletons on main pages are invisible to screen readers.** `devices/index.vue:66-70`, `devices/[id].vue:280`, `recharge.vue:75` wrap skeletons in `aria-hidden` with no `role="status"`; `reminders/index.vue:55-58` already has the pattern. Copy it into the remaining `#loading` slots (10 files).
5. **[P2] Crop-failure fallback silently uploads the uncropped original.** `devices/[id].vue:261-263`; add an info toast or route to `avatarError`. Confidence med.
6. **[P2] Shared-view map swallows query errors.** `DeviceMapPage.vue:561` passes `:optional="sharedView"`; `QueryState.vue:27,35` gates pending and error on `!optional`. Add a compact retry bar over the map.

### W15 Visual consistency and design tokens (cross-cutting)

Verdict: foundation disciplined; gaps are a missing dark token pair, a border relapse on map controls, and ad-hoc chrome values.

1. **[P1] `--color-danger-soft` pair has no dark-theme override.** `base.css:16-17`; `.dark` (`:41-63`) overrides warning but not danger; consumers `BaseModal.vue:58`, `ResultModal.vue:37`, `Tag.vue:12`, `VerificationCodeInput.vue:180`. See Top #8.
2. **[P1] Map zoom buttons break the borderless spec and their cluster.** `MapCanvas.vue:929,937` `rounded-lg border border-fill shadow-sm` vs the sibling my-location button at `:920` (`rounded-xl bg-surface-elevated shadow-lg`). Alignment plan §8 rules borders out.
3. **[P1] Off-token gray in device-marker fallback initial.** `MapCanvas.vue:360` `#6b7280` vs token gray `#6b6b6c` used at `:386,556,578`; use `var(--color-text-secondary)`.
4. **[P2] Sheet radii and backdrop alphas are ad-hoc.** `BaseDrawer.vue:126` and `LanguagePickerDrawer.vue:76` `rounded-t-[20px]`; `TrackCalendarModal.vue:66` `rounded-t-[28px]`; backdrops `bg-black/50` (`BaseModal.vue:32`, `TrackCalendarModal.vue:63`) vs `bg-black/35` (`LanguagePickerDrawer.vue:73`). Add `rounded-sheet` and `backdrop-scrim`.
5. **[P2] Disabled feedback uses three opacities.** `disabled:opacity-50` in 15 files; `disabled:opacity-60` in `SavedLoginAccounts.vue:81`, `track-setting.vue:100`, `FenceTabContent.vue:77`, `MapRailButton.vue:15`, `recharge.vue:96`; `data-[disabled]:opacity-40` in `TrackCalendarModal.vue:83,89`. Standardize.
6. **[P2] Chat bubble radii bypass the token registry.** `rounded-3xl` at `ChatMessageBubble.vue:107,125,160`, `ChatMediaBubble.vue:131`; `rounded-2xl` at `ChatLocationBubble.vue:56`, `ChatServiceBubble.vue:155`, `ChatMediaBubble.vue:81`. Add `rounded-bubble`.

### W16 Motion and transitions (cross-cutting)

Verdict: disciplined house motion system; one perf gap in list reveal and small token drifts.

1. **[P1] Blur reveal animates `filter` on every list row at once.** `base.css:239-242`, keyframe `:228`; `useListReveal.ts:40` caps delay only; `chat/index.vue:144` renders the full session list. Gate to `.list-reveal > :nth-child(-n+12)` or drop the blur; update `motion.test.ts:126-129`. See Top #10.
2. **[P2] Back-to-top FAB teleports in/out on a bare `v-if`.** `chat/session.vue:426`; wrap in a 160-200ms opacity + 4px translateY transition with a reduced-motion fade.
3. **[P2] Route-enter timer is desynced from its CSS animation.** `useRouteEnterAnimation.ts:2` 220ms vs `base.css:222` 180ms. Share one constant.
4. **[P2] AZ rail bubble uses Tailwind's default easing.** `AzIndexRail.vue:116` bare `transition-opacity` vs `:102` `duration-150 ease-[var(--ease-out)]`.
5. **[P2] Calendar day reduced-motion fallback drops the easing token.** `TrackCalendarModal.vue:202` `transition: opacity 150ms;` vs `:139-141,157-159` `var(--ease-out)`.

### W17 Copy and i18n consistency

Verdict: key parity airtight; error paths bypass i18n and zh-TW/en have clusters of un-localized copy.

1. **[P1] Hardcoded zh-CN error copy in bridge and account/pay code.** `bridge/client.ts:21,29,37,49,56,61,68,90,99`; `useAccounts.ts:57`; `auth/index.ts:13`; `useAccountProfile.ts:52`; `api/device.ts:975,984`; `add-friend.vue:78` matches raw backend `'不是好友'`. Give errors stable codes and translate at display (reuse `device.startChatUnavailable`). See Top #11.
2. **[P2] zh-TW emergency/fence blocks keep mainland vocabulary.** `zh-TW.json:362-377,415` 添加 vs 新增; `:377` 電話聯繫人 vs 聯絡人; `:381,411` 保存 vs 儲存; `:369,436-437,441-442` 設備 vs 裝置; `:244-245` unconverted; `:453` 導航到 TA.
3. **[P2] en.json mixes Title Case into a sentence-case file, plus "a feedback".** `en.json:361,365,371-372,382-383,405-407,413` vs `:403,342,240`; `:526,530` "Submit a feedback" → "Send feedback".
4. **[P2] zh-CN punctuation/wording slips.** `zh-CN.json:362` “手机号数最大数量为{phoneMax}”; `:540` half-width commas + ASCII `->`; `:245` placeholder lacks 或.
5. **[P2] Terminology drift: 频道 vs 会话.** `zh-CN.json:25` 该频道不可用 / `en.json:25` "This channel is unavailable" at `chat/session.vue:379` vs 会话 at `:10,:28`.

### W18 Mobile WebView ergonomics (cross-cutting)

Verdict: e8ad9dd baseline is solid and mostly complete; two cross-cutting gaps plus small focus/touch items.

1. **[P1] No `-webkit-tap-highlight-color` reset.** `base.css:80-91`; `rg tap-highlight` empty; native gray flashes stack on every `active:` press tint. See Top #9.
2. **[P1] `--keyboard-inset` is read but never set.** `base.css:97`, `ToastHost.vue:14`, `AppLayout.vue:22-28`. (Duplicate of W1 #1.) See Top #3.
3. **[P2] Fence name input has no visible focus state.** `FenceTabContent.vue:62-70` `outline-none bg-transparent`; apply `opacity-75 focus:opacity-100` like `input-field`/`SearchField.vue:44`.
4. **[P2] Clear button is a 40.5px target.** `SearchField.vue:61` `h-9 w-9`; inputs are `h-10` = 45px (worker's 40px/36px values were based on 16px rem). See Top #16.

## Refuted, corrected, and stale

Main-thread checks on the heaviest claims:

- **Refuted — orphaned locale keys fail the unused-key test (W17 #1).** `locales.test.ts` builds dynamic key patterns from every `t(\`${ns}.${key}\`)` template (`CategoryReportForm.vue:98-144`); the resulting `SEGMENT` alternation matches `profile.location`, `profile.block`, and `profile.exitGroup`. `isUsed()` returns true for all three. Dropped.
- **Refuted — TrackPointDrawer `ROW_HEIGHT = 63` vs 56px rows (W5 #1).** Root font size is 18px (`base.css:76`), so `min-h-14` = 3.5rem = 63px. The constant matches the row height exactly. Dropped.
- **Corrected — Calendar prev/next buttons are 40px (W5 #4).** `h-10 w-10` = 45px at the 18px root, already at/above 44px. Dropped.
- **Corrected — 36px targets (W13 #5, W4 #4, W18 #4).** `h-9 w-9` = 40.5px; `h-10` inputs = 45px and pass. The remaining under-44 targets are the `h-9` clear button, fence ± buttons, SOS delete, and copy IMEI.
- **Corrected — Media bubble 200x160 (W7 #2).** `h-50 w-40` = 225x180px; the crop finding stands.
- **Corrected — minor px values:** empty account block is 121.5px not ~108px (W10 #6); contact rows are 67.5px vs 63px not 60px vs 56px (W9 #5); A–Z rail covers x 18-40.5px not 16-36px (W9 #7); settings row dead ring is 18px not 16px (W2 #2).
- **Stale behavior maps:** `device-reminders.md:12,30,42` still describes the old 提醒内容 dialog (now inline error); `device-location.md` says the tap hint lasts ~1.6s (now press-time feedback); `chat.md` mentions an elapsed/total voice clock; `device-contacts.md` says the emergency empty state is sr-only (now visible); `device-list.md` says 14px subtitle (code uses 16px `text-body`).

## What is already good (deliberate, do not re-litigate)

- Mutation guards are consistent: every consumer checks `isLoading`, disables submit, and locks confirm dialogs; payment is a proper state machine with failed/retry/reset; share-location is optimistic with rollback; unbind prunes cache before navigation.
- Motion is disciplined: `--ease-out`/`--ease-in-out`/`--ease-drawer` tokens, asymmetric drawer timing (320ms in, 180ms out), velocity-gated drag, `press`/`press-tint` shortcuts, thorough reduced-motion fallbacks, no ungated `hover:`.
- Tokens are used widely: uniform `p-4` page padding, `press` shortcuts, status/muted contrast passes (`#6b6b6c` on white 5.3:1; dark `#999a9b` on `#121212` 6.6:1), borderless rows on white cards.
- Native-parity decisions in `docs/uiux-alignment-plan.md` (green primary, fence green `#00FF00`, track red `#FF0000`, radio vs check icons, no dividers, 保留 H5 items) are out of scope and were respected by the workers.
- Feature maps and docs were used as the baseline; the stale lines above are documentation touch-ups, not code defects.

## Limits

- Static audit only: no DevServer, ego-browser, screenshot sweep, or physical device run was performed. Runtime-only issues (timing, real layout at 320px, map rendering) remain unverified unless a worker cited a test.
- Findings are code-anchored with per-item confidence; main-thread spot checks covered the top items, not all 109.
- Dev/QA pages `test-tools` and `permission-test` were scanned only by the cross-cutting workers (W13, W14), not audited as slices.
- Worker reports are saved verbatim under `.tmp/uiux-swarm/W*.md` (gitignored) for traceability.
