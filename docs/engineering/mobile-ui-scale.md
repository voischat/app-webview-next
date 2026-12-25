# Mobile UI scale

The app must scale with the device viewport. The first attempt drove `html { font-size }` from JS
and was rejected: WebViews on different phones render different root font sizes (Android applies
the system font scale to the WebView root), so any rem-based mechanism is not portable and every
rem-derived size compounds the user's font setting. The shipped mechanism derives the unit from the
viewport width instead, which is independent of root font settings.

## The unit

`apps/website/src/styles/base.css` defines, on `:root`:

```css
--ui-unit: calc(100vw / 375); /* 1 design px at the 375px reference width */
```

Chrome 70 has no `min()`/`max()`/`clamp()`, so the band is clamped with media queries placed after
the base `:root` rule (same specificity, later in source order wins):

| Viewport | `--ui-unit` | Why this bound |
| --- | --- | --- |
| ≤ 320px | `calc(320px / 375)` = 0.853px | Floor. 320px is the narrowest supported phone (the compat sweep's 320×568 edge); below it the UI stops shrinking so touch targets stay legible. At exactly 320px the value equals `100vw / 375`, so the boundary is seamless. |
| 321–439px | `calc(100vw / 375)` | Continuous scaling across every real phone. |
| ≥ 440px | `calc(440px / 375)` = 1.173px | Cap. 440px is above the widest common phone (430px iPhone Pro Max), so no device is clamped; desktop preview windows stop growing and render as a 440px device. |

Reference sizes (`h-11` = `2.75rem` = 49.5 design px): 42.2px at the floor, exactly 49.5px at
375px, 54.6px at 414px, 58.1px at the cap.

## Mechanism

`apps/website/uno.config.ts` registers a `postprocess` hook. UnoCSS calls it once per generated
utility with the util's `[property, value][]` entries (verified against `@unocss/core` 66.14:
`Postprocessor = (util: UtilObject) => …`, selectors and media conditions live outside entries and
are never rewritten). Each string value runs through `scaleCssLengths` in
`apps/website/src/utils/ui-unit.ts`:

- `rem` → design px: 1rem = 18 design px (the static reference root), e.g. `2.75rem` →
  `calc(49.5 * var(--ui-unit))`. Handles negatives, fractions, and lengths inside `calc()`/`min()`
  expressions — e.g. the map-viewport offset `calc(3.5rem + env(safe-area-inset-top,0px))` becomes
  `calc(calc(63 * var(--ui-unit)) + env(safe-area-inset-top,0px))`; a nested `calc()` is valid CSS.
- `px` → `calc(N * var(--ui-unit))`, so custom rules (`rounded-standard` 12px), arbitrary bracket
  utilities (`h-[220px]`, `rounded-t-[20px]`, `max-h-[640px]`, `text-[10px]`), and Wind3 values
  (`border-2`, shadow offsets) all scale.
- Skipped lengths: `0px` (zero either way), `1px` hairline borders (a 1px divider must not smear
  into 1.2px on larger phones), and sentinel lengths with `|n| ≥ 1000` — `rounded-full`'s 9999px
  radius and offscreen pushes are not real sizes and stay physical.
- Never touched: values containing `url(...)` or quotes (`presetIcons` emits data-URI background
  images; rewriting inside them would corrupt icons), and the tokens `%`, `em`, `vw`/`vh`/`dvh`,
  `ch`, `s`/`ms`, `deg`, `fr`, `env(safe-area-inset-*)` bodies, and unitless numbers — the length
  regex only matches `<number>rem|px`, so these pass through by construction.

`html { font-size: 18px }` stays in `base.css` as the static fallback for any CSS that still
resolves rem against the root (library-injected styles, future additions); no JS touches the root
font and nothing in the app's own styles now depends on it.

## 375px equivalence invariant

At a 375px viewport `--ui-unit` resolves to exactly 1px, so `calc(N * var(--ui-unit))` equals
today's pixel output and nothing changes on the reference device. `ui-unit.test.ts` asserts this by
folding `var(--ui-unit)` = 1px back into every rewritten sample and comparing it with the
rem→design-px fold (1rem = 18px) of the original. Also asserted in the real build output:

```
.h-11{height:calc(49.5 * var(--ui-unit))}
.rounded-standard{border-radius:calc(12 * var(--ui-unit))}
.map-viewport{…top:calc(calc(63 * var(--ui-unit)) + env(safe-area-inset-top,0px));…}
.rounded-full…{border-radius:9999px}      # sentinel kept
border-width:1px                          # hairline kept
```

The main stylesheet (`dist/assets/index-*.css`, `vp build` exit 0) contains 371
`var(--ui-unit)` occurrences and no `calc(`/`ui-unit` inside any icon data URI.

## Follow-up sweep

The postprocess only reaches UnoCSS-generated entries, so scoped `<style>` blocks and JS px
constants got an explicit pass:

1. Shared JS scale: `uiScale()` in `apps/website/src/utils/ui-unit.ts` mirrors the CSS band
   exactly (`<= 320 → 320/375`, `>= 440 → 440/375`, else `width/375`; non-finite or non-positive
   widths fall back to 1, the 375px reference scale). Components pair it with VueUse
   `useWindowSize` wherever a px number must stay live across rotation.
2. Scoped styles converted to `calc(N * var(--ui-unit))` (1rem = 18 design px):
   `TrackCalendarModal.vue` (day disc 45px, compact-day rows 40.5px, compact sheet paddings 18px
   and 13.5px, day label 15.75px), `MapPointPanel.vue` chip padding (9px), `AppLayout.vue` fab
   offset (36px), `ReminderTimeWheel.vue` (band radius 12px, column widths 72px/64px, option text
   22.5px), and `BaseDrawer.vue` collapsed peek (`translateY(calc(100% - calc(44 *
   var(--ui-unit))))`).
3. JS constants with CSS twins scale together:
   - `TrackPointDrawer.vue` `ROW_HEIGHT = 63` → `63 * uiScale(width)` as a reactive computed;
     spacer heights and the virtual-window math recompute on resize.
   - `BaseDrawer.vue` `PEEK_HEIGHT = 44` → the collapsed-CSS twin above and the drag fallback
     (`sheetHeight - 44 * uiScale()`, read at pointerdown) agree at every width.
   - `SwipeActionsRow.vue` `ACTION_WIDTH = 72` → the inline `--swipe-reveal` custom property and
     the actions container width are `calc(72 * var(--ui-unit))` strings; the rubber-band reveal
     is measured from the actions container at pointerdown with a `72 * uiScale()` fallback.
   - `ReminderTimeWheel.vue` feeds `--wheel-row-height`/`--wheel-height`/`--wheel-inset` with
     scaled px (`44`/`220` × `uiScale(width)`) and re-renders all columns on width change; drag,
     tap and wheel math divide by the same scaled row height. `WHEEL_ROW_HEIGHT` in
     `reminder-wheel.ts` stays the design constant: position math is in row units and receives
     the scaled height as a parameter.
   - `DeviceMapPage.vue` `DRAWER_PEEK = 44` and the panel fallbacks (`FALLBACK_PANEL_HEIGHT` 338
     in DeviceMapPage, 404 in `pages/devices/[id]/track.vue`) scale via `uiScale()`; real panel
     heights keep coming from `getBoundingClientRect()`.
4. Deliberately physical px: 1px hairline dividers, `VerificationCodeInput.vue`'s 1.5px rings,
   `ReminderTimeWheel.vue`'s 2px keyboard-focus inset ring and 2px focus rings, motion offsets
   (`FormFieldError.vue` `translateY(-2px)`, `pages/chat/session.vue` `translateY(4px)`,
   list-reveal blur/offset), ±9999px offscreen/sentinel pushes, gesture slop thresholds
   (8/24/40px — finger-space distances), the wheel's blur (≤ 2.4px) and 700px perspective
   (optical effects, not layout), media-query thresholds (`AzIndexRail.vue` 520px, calendar
   640px), and every `MapCanvas.vue` injected string.

Remaining known fixed-size overlays: MapCanvas only — marker content, the device pin, the
position ring (63px pixel-art asset), track dots, and the tap hint. AMap positions markers in
map-space px, so each overlay needs its own call; revisit on the device sweep.

## Risks

- Chrome 70 floor: `calc()` (26+), `var()` (49+), `media queries`, nested `calc()` are all
  supported; the band avoids `min()`/`max()`/`clamp()` (Chrome 79+) by design. Confirm in the
  `verify-vois-compat` Chromium 70/64 sweep.
- `100vw` includes a classic scrollbar on desktop preview, so the unit runs slightly wider than
  the real inner width there. Mobile WebViews use overlay scrollbars and are unaffected.
- If `--ui-unit` ever failed to resolve, every scaled declaration would drop (invalid `var()` at
  computed-value time). The variable is defined statically in `base.css` with no JS involvement;
  the failure mode requires the stylesheet itself to be missing.
- MapCanvas overlays stay fixed-size while neighboring UI scales; revisit on the device sweep only
  if a mismatch shows.
