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

`html { font-size: 18px }` stays in `base.css` as the static fallback for CSS not yet swept
(`.vue` scoped styles still resolve rem against it); no JS touches the root font.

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

The postprocess only reaches UnoCSS-generated entries. What still needs a pass, 58 tokens total:

1. JS px constants with CSS twins, never convert one side alone: `PEEK_HEIGHT = 44` in
   `components/BaseDrawer.vue` with its `translateY(calc(100% - 44px))` twin,
   `ROW_HEIGHT = 63` in `components/device/TrackPointDrawer.vue` (spacer heights and
   virtual-window math), `WHEEL_ROW_HEIGHT = 44` in `utils/reminder-wheel.ts` (drives
   `--wheel-row-height`, wheel inset, drag math).
2. Scoped `<style>` px, 14 tokens in 7 files: `ReminderTimeWheel.vue` (12px radius, 2px focus
   ring, 72/64px widths), `VerificationCodeInput.vue` (3 hairline rings at 1.5px),
   `TrackCalendarModal.vue`, `AzIndexRail.vue`, `BaseDrawer.vue`, `FormFieldError.vue`
   (`translateY(-2px)`), `pages/chat/session.vue` (`translateY(4px)`).
3. MapCanvas injected px strings: 41 tokens across marker content, the device pin, the position
   ring (63px pixel-art asset), track dots, and the tap hint — AMap markers are positioned in
   map-space px; decide per overlay rather than bulk-converting.

Keep px deliberately: hairline rings (1.5px, 2px), motion offsets (2px, 4px), offscreen pushes
(`-9999px`), the crop veil (`9999px`).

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
