import { describe, expect, it } from 'vite-plus/test'
import { createGenerator } from 'unocss'
import unoConfig from '../../../../apps/website/uno.config.ts'

describe('banned utilities', () => {
  it('blocks text-xs and keeps the text scale', async () => {
    const uno = await createGenerator(unoConfig)
    const blocked = ['text-xs', 'text-xs/4']
    const allowed = ['text-small', 'text-2nd-body', 'text-body']

    for (const token of blocked) expect(uno.isBlocked(token), token).toBe(true)
    for (const token of allowed) expect(uno.isBlocked(token), token).toBe(false)
  })

  it('blocks modern viewport units, even inside arbitrary values', async () => {
    const uno = await createGenerator(unoConfig)
    const blocked = [
      'h-[calc(100svh-3.5rem)]',
      'min-h-[calc(100svh-3.5rem)]',
      'h-svh',
      'h-dvh',
      'min-h-svh',
      'w-dvw',
    ]
    const allowed = ['h-screen', 'min-h-screen', 'h-[calc(100vh-3.5rem)]']

    for (const token of blocked) expect(uno.isBlocked(token), token).toBe(true)
    for (const token of allowed) expect(uno.isBlocked(token), token).toBe(false)
  })

  it('blocks unsupported motion utilities and keeps the supported motion utilities', async () => {
    const uno = await createGenerator(unoConfig)
    const blocked = [
      'transition-all',
      'hover:transition-all',
      'transition-[all]',
      'transition-[all,opacity]',
      'hover:transition-[all]',
      'transition-property-all',
      'transition-property-[all]',
      '[transition:all_200ms]',
      'transition-discrete',
      'ease-[linear(0,0.5,1)]',
      'ease-[linear(0,_0.5,_1)]',
      'hover:ease-[linear(0,_0.5,_1)]',
      'transition-ease-[linear(0,_0.5,_1)]',
      'animate-ease-[linear(0,_0.5,_1)]',
      '[transition-timing-function:linear(0,_1)]',
      '[translate:10px]',
      '[scale:1.1]',
      '[rotate:45deg]',
      '[transition-behavior:allow-discrete]',
      '[animation-timeline:view()]',
    ]
    const allowed = [
      'press',
      'press-tint',
      'transition-transform',
      'transition-colors',
      'transition-[transform,color,background-color]',
      '[transition:transform_200ms]',
      '[translate:none]',
      '[animation:spin_1s_linear]',
      'translate-x-5',
      'scale-100',
      'ease-[var(--ease-out)]',
      'hover:ease-[var(--ease-out)]',
    ]

    for (const token of blocked) expect(uno.isBlocked(token), token).toBe(true)
    for (const token of allowed) expect(uno.isBlocked(token), token).toBe(false)
  })
})
