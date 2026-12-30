import { defineConfig } from 'unocss'
import { presetAttributify, presetIcons, presetWind3 } from 'unocss'
import { scaleCssLengths } from './src/utils/ui-unit.ts'
import blocklist from './uno.blocklist.json' with { type: 'json' }

type BlocklistEntry = [pattern: RegExp, meta: { message: string }]

export const BLOCKED_UTILITIES: BlocklistEntry[] = blocklist.map(({ pattern, message }) => [
  new RegExp(pattern),
  { message },
])

export default defineConfig({
  presets: [
    presetWind3(),
    presetAttributify(),
    presetIcons({
      scale: 1,
      mode: 'mask',
      warn: true,
      extraProperties: {
        display: 'inline-block',
        'vertical-align': 'middle',
      },
    }),
  ],
  blocklist: BLOCKED_UTILITIES,
  postprocess: [
    (util) => {
      for (const entry of util.entries) {
        const value = entry[1]
        if (value === undefined) continue
        entry[1] = scaleCssLengths(`${value}`)
      }
    },
  ],
  preflights: [
    {
      getCSS: () => `
.input-field::placeholder { color: var(--color-text-secondary); }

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
input[type='search']::-webkit-search-cancel-button {
  appearance: none;
}
`,
    },
  ],
  theme: {
    colors: {
      'chat-accent': 'var(--color-chat-accent)',
      'chat-accent-text': 'var(--color-chat-accent-text)',
      'chat-accent-deep': 'var(--color-chat-accent-deep)',
      primary: 'var(--color-primary)',
      'primary-text': 'var(--color-primary-text)',
      'primary-disabled': 'var(--color-primary-disabled)',
      'primary-disabled-text': 'var(--color-primary-disabled-text)',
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
      fill: 'var(--color-fill)',
      'text-primary': 'var(--color-text-primary)',
      'text-secondary': 'var(--color-text-secondary)',
    },
    fontFamily: {
      sans: '"SF Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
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
    press:
      'transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'press-tint':
      'transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    page: 'min-h-[var(--app-height)] bg-surface text-text-primary',
    panel: 'rounded-standard bg-surface-elevated',
    'panel-row': 'flex items-center justify-between px-4',
    'nav-item':
      'panel-row rounded-standard bg-surface-elevated text-body transition-colors duration-150 ease-[var(--ease-out)] active:bg-surface-field motion-reduce:transition-none',
    card: 'bg-surface-elevated rounded-standard p-4',
    'map-viewport': 'fixed left-0 right-0 top-[calc(3.5rem+env(safe-area-inset-top,0px))] bottom-0',
    radio:
      'h-5 w-5 flex-none rounded-full transition-colors duration-150 ease-[var(--ease-out)] motion-reduce:transition-none',
    'radio-on': 'bg-primary',
    'radio-off': 'bg-fill',
    'status-dot': 'absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-surface',
    'btn-primary':
      'w-full h-12 rounded-button bg-primary text-primary-text text-header font-medium flex items-center justify-center disabled:bg-primary-disabled disabled:text-primary-disabled-text transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'btn-secondary':
      'w-full rounded-button bg-surface-elevated px-4 py-3 text-body disabled:opacity-50 transition-[transform,color,background-color,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'btn-danger':
      'w-full rounded-button bg-surface-elevated px-4 py-3 text-body text-danger disabled:opacity-50 transition-[transform,color,background-color,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'modal-action':
      'h-12 flex-1 rounded-button text-header font-medium flex items-center justify-center disabled:bg-primary-disabled disabled:text-primary-disabled-text transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    chip: 'h-10 px-4 rounded-standard text-2nd-body font-medium flex items-center justify-center transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'chip-selected': 'bg-primary text-primary-text',
    'chip-unselected': 'bg-surface-muted text-text-primary',
    fab: 'h-14 w-14 rounded-full bg-surface-elevated flex items-center justify-center text-3xl leading-none text-primary shadow-lg transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'row-chevron': 'ml-2 flex-none text-xl text-text-secondary i-ph-caret-right',
    'icon-button':
      'flex-none flex items-center justify-center rounded-small text-text-secondary disabled:opacity-50 transition-[transform,color,background-color,opacity] duration-150 ease-[var(--ease-out)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100',
    'page-title': 'text-title-compact font-semibold text-text-primary',
    'section-title': 'text-subtitle font-semibold text-text-primary',
    'input-field':
      'w-full bg-surface-input rounded-standard p-4 text-body text-text-primary resize-none outline-none opacity-75 focus:opacity-100 transition-opacity duration-150 ease-[var(--ease-out)] motion-reduce:transition-none',
    'z-modal': 'z-50',
    'z-drawer': 'z-60',
    'z-drawer-content': 'z-70',
  },
})
