# Motion opportunities audit

Survey of every screen and shared component in `apps/website` for animation
improvements, under the Chrome 70 floor documented in
[`motion-ai-kit.md`](./motion-ai-kit.md).

**Method.** Six read-only scouts partitioned the app (chat, devices, map
screens, meta pages, shared components, shell and tokens). Each read
`motion-ai-kit.md`, `apps/website/src/styles/base.css` (easing tokens) and
`apps/website/uno.config.ts` (shortcuts) first, then listed proposals with
exact values. Line numbers match the tree at the audit commit; re-check the
location when a lane picks an item.

**Ground rules for every item.** Animate `transform`, `opacity`, `color`,
`background-color` only. Easing comes from the base.css tokens (`--ease-out`,
`--ease-in-out`, `--ease-drawer`). Every item ships with its reduced-motion
plan (`motion-reduce:transition-none` or an `@media` override). `prefers-reduced-motion`
is never matched on Chrome 70-73, so motion must stay usable without it.
Nothing here animates `width`, `height`, `top`, `left`, `margin` or `padding`.

Priority: **P0** primary-flow polish, S/M effort; **P1** secondary flows;
**P2** nice-to-have. Effort: S small, M medium.

## Shipped in this lane

| Location | Surface | Change |
| --- | --- | --- |
| `components/device/MapPointPanel.vue` | segmented tablist + tabpanel | Sliding active pill (WAAPI FLIP, `translateX`+`scaleX`, 200ms `--ease-out`) and direction-aware out-in content transition (leave 140ms, enter 200ms, ±16px). Snaps on mount, resize, tab rebuild, collapsed drawer and reduced motion. |

## P0

| # | Location | Surface | Proposal | Chrome 70 | Reduced motion | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `styles/base.css` + skeleton consumers (settings, groups members, translation, map address) | skeleton loaders | Shared `.skeleton-pulse` keyframe on the gray blocks: `opacity 1 → 0.45 → 1`, 1.2-1.4s `--ease-in-out` infinite alternate (replaces the MapPointPanel address skeleton idea too) | OK | `animation: none` | S |
| 2 | `uno.config.ts:123-124` (`btn-primary`) → `CategoryReportForm`, `ReportTargetForm`, `login.vue`, `bluetooth-ai-translate-active.vue` | submit buttons | Extend shortcut with `transition-[transform,background-color]`; disabled background stops snapping | OK | already guarded | S |
| 3 | `pages/chat/session.vue:427-435` | back-to-bottom FAB | Wrap in `Transition`: enter `opacity 0→1` + `translateY(8px)→0` 150ms `--ease-out`; leave 150ms opacity only | OK | opacity-only fade | S |
| 4 | `components/chat/ChatMediaBubble.vue:86-92` | image/video thumbnail | Fade the `<img>` in on `@load`, `opacity 0→1` 180ms `--ease-out` | OK | keep fade (opacity allowed) | S |
| 5 | `components/device/FrequencySettingPanel.vue:99` | frequency radio dot | `transition-colors 150ms --ease-out` on the radio span, matching the reminder radios (`[reminderId].vue:451`) | OK | `transition-none` | S |
| 6 | `styles/base.css:223-225` + `composables/useRouteEnterAnimation.ts:3` | route enter | Unify the fade: page-enter gains `translateY(6px)` at 220ms `--ease-out` (matches the 220ms class hold); keep reduced-motion opacity-only; align the list-reveal overlap | OK | existing override | S |

## P1

| # | Location | Surface | Proposal | Chrome 70 | Reduced motion | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 7 | `pages/devices/[id]/emergency-contacts/index.vue:204` | contacts list | Wrap `<ul>` in `useListReveal` (existing 280ms / 24ms stagger) | OK | built in | S |
| 8 | `pages/devices/[id]/groups/index.vue:69,101` | created/joined group lists | `useListReveal` on both lists | OK | built in | S |
| 9 | `pages/devices/[id]/contacts/add.vue:185,227` | select-all + row radios | `transition-colors 150ms --ease-out` (matches `members/add.vue:157`) | OK | `transition-none` | S |
| 10 | `components/device/MapCanvas.vue:90` | tap-hint text | Enter `opacity 0→1` + `scale(0.96)→1` 150ms `--ease-out`; leave opacity 100ms | OK | opacity fade, scale dropped | S |
| 11 | `components/device/DeviceMapPage.vue:651` + `pages/devices/[id]/track.vue:425` | map right-rail buttons | `<Transition>`: enter `opacity` + `translateX(12px)→0` 180ms; exit opacity 150ms | OK | opacity-only | S |
| 12 | `pages/chat/session.vue:416-422` | realtime PTT pill | Opacity fade 180ms `--ease-out` both ways, no transform (mid-list text) | OK | same fade | S |
| 13 | `components/chat/ChatSessionRow.vue:56-60` | unread badge | `opacity 0→1` + `scale(0.9)→1` 150ms, origin center | OK | opacity-only | S |
| 14 | `components/AzIndexRail.vue:109-119` | letter bubble | Enter `opacity 0→1` 120ms; inner span `scale(0.6)→1` 150ms `--ease-out` (keep transform on the script-written outer node untouched) | OK | opacity only | S |
| 15 | `components/ImageCropper.vue:85-95` | cropper mount | Fade the wrapper `opacity 0→1` 180ms `--ease-out` (reuse page-enter) | OK | keep fade | S |
| 16 | `components/BaseModal.vue:53-64` + `uno.config.ts` `modal-action` | confirm button loading | Thread the `loading` prop to `:disabled`; extend `modal-action` with `background-color` in the transition | OK | guarded | M |
| 17 | `components/AppLayout.vue:38` | fixed action footers | On footer first mount: `opacity 0→1` + `translateY(8px)→0` 180ms `--ease-out`; exit 180ms opacity-only. Padding changes keep snapping | OK | opacity-only 150ms | M |

## P2

| # | Location | Surface | Proposal | Chrome 70 | Reduced motion | Effort |
| --- | --- | --- | --- | --- | --- | --- |
| 18 | `components/device/MapPointPanel.vue:118-130` | address skeleton → text | Crossfade address text on `addressPending` false edge, opacity 150ms | OK | keep fade | S |
| 19 | `components/DeviceListItem.vue:57-61,74` | online/battery colors | `transition-colors 150ms --ease-out` on the status span and battery wrapper | OK | `transition-none` | S |
| 20 | `components/QrCodeCard.vue:16-21` | QR image | Fade `img` `opacity 0→1` 150ms on load | OK | keep fade | S |
| 21 | `pages/devices/[id]/groups/[groupId]/members/add.vue:178` | select-all radio | `transition-colors 150ms` (its row radios already do) | OK | `transition-none` | S |
| 22 | `pages/devices/recharge.vue:99` | device card list | `useListReveal` on the `<ul>` | OK | built in | S |
| 23 | `components/device/VerificationCodeInput.vue:179` | invalid OTP | Optional 240ms shake `translateX 0→-3px→3px→0` on the invalid frame; color fade stays | OK | omit shake | S |
| 24 | `components/settings/QueryState.vue:57-64` | session-expired overlay | Enter opacity fade 180ms, exit 150ms | OK | same fade | S |
| 25 | `components/chat/ChatComposer.vue:81-89` | send button enable | `transition-[opacity] 150ms --ease-out` (matches `input-field`) | OK | `transition-none` | S |
| 26 | `pages/devices/[id]/track.vue:413-416` | date pill | Swap `press` for `press-tint` for the danger→white color change | OK | guarded | S |
| 27 | `components/device/DeviceMapPage.vue:688-696` | fence-alert banner | Keyframe fade + `translateY(8px)→0` 180ms `--ease-out` | OK | fade-only 120ms | S |
| 28 | `components/device/AmapNavigationFrame.vue:15-18` | navigation frame mount | Root opacity fade 180ms | OK | keep fade | S |
| 29 | `components/login/LoginAccountInput.vue:50-64` | account dropdown | Enter keyframe `opacity 0` + `translateY(-4px)→0` 150ms `--ease-out` | OK | opacity keyframe | S |
| 30 | `pages/feature-support.vue:137`, `pages/permission-test.vue:154` | probe result text | `transition-colors 150ms --ease-out` on the status span | OK | `transition-none` | S |
| 31 | `pages/permission-test.vue:200-208` | call log entries | `list-item-reveal` 180ms on new `<li>` | OK | fade variant | S |
| 32 | `pages/qrcode-scan.vue:40-44` | QR grid | `list-reveal` with `--reveal-delay` = `min(i*20, 280)ms` | OK | existing fade | S |
| 33 | `components/login/SavedLoginAccounts.vue:127-151` | status label swap | 120ms opacity fade on the mounted overlay span | OK | none (instant swap) | S |
| 34 | ~20 list/card rows (e.g. `pages/devices/[id].vue:504,512,532`, `DeviceListItem.vue:48`, `ChatSessionRow.vue:34`, `groups/index.vue:73,105`) | row press | Add a colors-only `nav-row` shortcut for the repeated hand-rolled class string; card-style rows move to `press-tint` | OK | guarded | S |
| 35 | `components/chat/ChatVoiceBubble.vue:97` | waveform easing | Keyword `ease-in-out` → `var(--ease-in-out)` (hygiene) | OK | already none | S |
| 36 | `pages/index.vue:23-43` | home nav list | `list-reveal` on the list (280ms, 24ms stagger, cap 10) | OK | existing fade | S |
| 37 | `App.vue:71` | error → retry recovery | Opacity 180ms fade when RouterView returns from the error page | OK | opacity-only | S |

## Token drift and hygiene

- `components/device/TrackCalendarModal.vue:389,400` — reduced-motion
  transitions drop the easing; add `var(--ease-out)`.
- `styles/base.css:259` — reduced-motion sheet exit uses keyword `ease`;
  switch to `var(--ease-out)`. The 400ms toast `ease` (`:199,:300`) is the
  documented Sonner exception and stays.
- `composables/useRouteEnterAnimation.ts:3` (220ms) vs `base.css:224`
  (180ms) — pick one; item 6 proposes 220ms.

## Must stay still

- `--app-height` on resize/keyboard (`AppLayout.vue:27-29`): layout, snaps.
- Virtual list spacer heights and programmatic chat scroll anchoring.
- Per-keystroke list filtering (contacts search, group add) and keyboard nav.
- Reminder deletion collapse (would animate height) — swipe close is enough.
- `SearchField` clear-button appearance — keyboard-driven, high frequency.
- Calendar day cells, MapPointPanel step buttons, `settings/groups/.../members.vue`
  mode rows (a test pins the absence of transitions there).
- QueryState pending→success swaps on map pages: never delay first map paint.

## Script-written style blind spots (verified Chrome 70-safe as written)

`BaseDrawer.vue` drag (`transition:none` + `transform:translateY`),
`AzIndexRail.vue` bubble `translate3d`, `ReminderTimeWheel.vue` per-frame
`opacity`/`filter`/`transform` with reduced-motion off, `SwipeActionsRow.vue`
`translateX`/`opacity` strings, `MapCanvas.vue` marker `cssText`,
`TrackCalendarModal.vue` `panelStyle` `translateX`, `AppLayout.vue` CSS vars
and `element.style.bottom`, `utils/clipboard.ts` hidden copy field,
`ChatVoiceBubble.vue` `animationDelay` object binding. No occurrence of
`@starting-style`, `linear()`, `transition: all`, independent
`translate`/`scale`/`rotate`, `@property` or timeline CSS in script or
stylesheet.

## Already good (keep)

Sheet/drawer 320ms `--ease-drawer` enter + faster exit with reduced-motion
opacity swap; dialog `scale(0.96)` + fade; toast 400ms slide + swipe-follow;
press / press-tint / chip / fab / icon-button shortcuts with `motion-reduce`
guards; SwipeActionsRow drag-follow + 200ms `--ease-drawer` release;
TrackCalendarModal month slide 220ms + day-dot scale 150ms; date-pill cue
shake 460ms; list-reveal stagger 24ms via `useListReveal`; ToggleSwitch thumb;
FormFieldError 150ms reveal reserving space; chat new-message entrance 200ms;
ChatMediaPreview backdrop + panel scale 0.97; voice waveform while playing;
Avatar image fade 200ms; page route-enter fade.
