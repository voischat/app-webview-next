import { defineConfig } from 'unocss'
import { presetAttributify, presetIcons, presetWind3 } from 'unocss'

/** UnoCSS never shows a rule's message. banned-utilities.test.ts prints it, so every entry carries one. */
type BlocklistEntry = [pattern: RegExp, meta: { message: string }]

export const BLOCKED_UTILITIES: BlocklistEntry[] = [
  [/^(inline-)?grid(-|$)/, { message: 'Use flex instead of grid.' }],
  [/^gap(-|$)/, { message: 'Use space-* or margin instead of gap.' }],
  [
    /(?:s|d|l)v(?:h|w|min|max)(?![a-z])/,
    {
      message:
        'Use vh/screen or a pinned fixed layout; WebViews older than Chrome 108 drop these units.',
    },
  ],
  [
    /^text-xs(\/|$)/,
    { message: 'Use the text scale (text-small and up); text-xs is not part of it.' },
  ],
]

/**
 * Borderless UI: the Figma source barely uses borders. Separate surfaces with
 * `bg-surface` / `bg-surface-elevated` plus whitespace, and prefer a shortcut
 * over raw classes. A shortcut named after a built-in variant (`link`, `empty`)
 * silently emits no CSS.
 */
export default defineConfig({
  presets: [
    presetWind3(),
    presetAttributify(),
    presetIcons({
      // Icons match the surrounding font size exactly; no per-usage sizing.
      scale: 1,
      // Mask mode renders every icon as a CSS mask filled with `currentColor`, so
      // icons inherit text colour instead of baking in the SVG's own colours.
      mode: 'mask',
      warn: true,
      extraProperties: {
        display: 'inline-block',
        'vertical-align': 'middle',
      },
    }),
  ],
  blocklist: BLOCKED_UTILITIES,
  // The battery level picks one of these in `src/utils/battery.ts`; that file is
  // outside the scanner's include pattern (templates and JSX only), so the
  // classes need naming here to reach the generated CSS.
  safelist: [
    'i-ph-battery-full-fill',
    'i-ph-battery-high-fill',
    'i-ph-battery-medium-fill',
    'i-ph-battery-low-fill',
    'i-ph-battery-warning-fill',
  ],
  preflights: [
    {
      getCSS: () => `
.input-field::placeholder { color: var(--color-text-secondary); }

/*
 * Text entry reset. The Tailwind preflight only sets font and margin on form
 * controls, so a browser's own border, focus ring, and search-field chrome
 * survive it. Scope to text-like inputs and leave checkbox/radio/range alone,
 * since appearance:none would erase those entirely.
 */
input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='file']),
textarea {
  appearance: none;
  border: 0;
  box-shadow: none;
  outline: none;
}
input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='file']):focus,
textarea:focus {
  outline: none;
  box-shadow: none;
}
/* Chrome/Safari draw a native cancel affordance inside type=search. */
input[type='search']::-webkit-search-cancel-button {
  appearance: none;
}
`,
    },
  ],
  theme: {
    colors: {
      primary: 'var(--color-primary)',
      'primary-text': 'var(--color-primary-text)',
      danger: 'var(--color-danger)',
      'danger-text': 'var(--color-danger-text)',
      'danger-soft': 'var(--color-danger-soft)',
      'danger-soft-text': 'var(--color-danger-soft-text)',
      promo: 'var(--color-promo)',
      surface: 'var(--color-surface)',
      'surface-elevated': 'var(--color-surface-elevated)',
      'surface-dialog': 'var(--color-surface-dialog)',
      'surface-muted': 'var(--color-surface-muted)',
      'surface-field': 'var(--color-surface-field)',
      'surface-input': 'var(--color-surface-input)',
      'surface-selected': 'var(--color-surface-selected)',
      'surface-online': 'var(--color-surface-online)',
      'status-online': 'var(--color-status-online)',
      'status-offline': 'var(--color-status-offline)',
      // Neutral fill for control tracks, checkboxes, radios and dots; a fill,
      // never a border.
      fill: 'var(--color-fill)',
      'text-primary': 'var(--color-text-primary)',
      'text-secondary': 'var(--color-text-secondary)',
    },
    fontFamily: {
      sans: '"SF Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    },
    fontSize: {
      title: ['1.5rem', '2rem'],
      'title-compact': ['1.125rem', '1.5rem'],
      subtitle: ['1.25rem', '1.75rem'],
      header: ['1rem', '1.5rem'],
      body: ['1rem', '1.5rem'],
      '2nd-body': ['0.875rem', '1.25rem'],
      small: ['0.75rem', '1rem'],
    },
  },
  rules: [
    ['rounded-standard', { 'border-radius': '12px' }],
    ['rounded-button', { 'border-radius': '12px' }],
    ['rounded-small', { 'border-radius': '8px' }],
    ['rounded-large', { 'border-radius': '16px' }],
  ],
  shortcuts: {
    // No borders anywhere: surfaces are separated by fill colour and whitespace.
    // Use `page`/`panel`/`card`/`nav-item` instead of reintroducing `border`.
    page: 'min-h-screen bg-surface text-text-primary',
    // Borderless grouped-list surface
    panel: 'rounded-standard bg-surface-elevated',
    // Row inside a panel; owns the shared row layout for panel-row and nav-item.
    // Height/font stay at the call site so rows can vary without overriding.
    'panel-row': 'flex items-center justify-between px-4',
    // Standalone elevated row for navigation entries. Avoid a `link` prefix: it
    // collides with UnoCSS's built-in `link` variant and emits `.link-item:link`.
    'nav-item': 'panel-row rounded-standard bg-surface-elevated text-body',
    card: 'bg-surface-elevated rounded-standard p-4',
    // Full-page map canvas pinned under the 3.5rem header. WebViews older
    // than Chrome 108 drop the `svh` unit at parse time, so a height calc
    // collapses the map onto its 320px minimum.
    'map-viewport': 'fixed left-0 right-0 top-14 bottom-0',
    // Round selection dot, the design system's picker control (Figma draws a
    // 20px primary circle, no check glyph). `-on` fills primary; `-off` uses
    // the fill colour so it stays visible on both light and dark surfaces.
    radio: 'h-5 w-5 flex-none rounded-full',
    'radio-on': 'bg-primary',
    'radio-off': 'bg-fill',
    // Presence dot overlaid on an avatar; the surface-coloured ring punches a
    // gap out of the avatar behind it.
    'status-dot': 'absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface',
    'btn-primary':
      'w-full h-12 rounded-button bg-primary text-primary-text text-header font-medium flex items-center justify-center disabled:opacity-50',
    // Outline buttons carry their affordance in a surface fill instead of a stroke
    'btn-secondary':
      'w-full rounded-button bg-surface-elevated px-4 py-3 text-body disabled:opacity-50',
    'btn-danger':
      'w-full rounded-button bg-surface-elevated px-4 py-3 text-body text-danger disabled:opacity-50',
    // One button in a modal's action row. Two of them split the row evenly, one
    // takes the whole width, so every dialog gets the same control size.
    'modal-action':
      'h-12 flex-1 rounded-button text-header font-medium flex items-center justify-center disabled:opacity-50',
    chip: 'h-10 px-4 rounded-standard text-2nd-body font-medium flex items-center justify-center transition-colors',
    'chip-selected': 'bg-primary text-primary-text',
    'chip-unselected': 'bg-surface-muted text-text-primary',
    // Round icon button (floating action button)
    fab: 'h-14 w-14 rounded-full bg-surface-elevated flex items-center justify-center text-3xl leading-none text-primary shadow-lg',
    // Chevron hint for rows that navigate somewhere. Size matches a body line so
    // it aligns with the label text instead of the row box.
    'row-chevron': 'ml-2 flex-none text-xl text-text-secondary i-ph-caret-right',
    // Square icon button used inside rows (copy, edit, clear).
    'icon-button':
      'flex-none flex items-center justify-center rounded-small text-text-secondary disabled:opacity-50',
    'page-title': 'text-title-compact font-semibold text-text-primary',
    'section-title': 'text-subtitle font-semibold text-text-primary',
    // Text entry reset: no native border, ring, or outline. Focus shows as
    // opacity alone (75% at rest, full when focused), so keep `outline-none`.
    // The placeholder colour lives in the preflight above; a `placeholder:`
    // utility here collides with it as `::placeholder::placeholder`.
    'input-field':
      'w-full bg-surface-input rounded-standard p-4 text-body text-text-primary resize-none outline-none opacity-75 focus:opacity-100 transition-opacity',
    'z-modal': 'z-50',
    'z-drawer': 'z-60',
    'z-drawer-content': 'z-70',
  },
})
