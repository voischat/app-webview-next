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
})
