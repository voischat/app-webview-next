import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'

/**
 * Repo rules a type checker cannot see. The failure names the replacement, so
 * the test is the instruction: no prose copy is needed beside it.
 */

const SRC = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT_SETUP = /<script\s+setup\b/
const COMPONENT_OBJECT = /\bdefineComponent\s*\(|\bsetup\s*\(/
const STYLE_ATTRIBUTE = /(^|\s)(?::|v-bind:)?style\s*=\s*"([\s\S]*?)"/g
const INSET_IN_STYLE =
  /(?:^|[;{,\s])['"]?inset(?:-(?:inline|block)(?:-(?:start|end))?|(?:Inline|Block)(?:Start|End)?)?['"]?\s*:/

function filesWith(extension: string, directory: string, found: string[] = []): string[] {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) filesWith(extension, path, found)
    else if (entry.endsWith(extension)) found.push(path)
  }
  return found
}

describe('source guards', () => {
  it('keeps every SFC on <script setup>', () => {
    const offenses: string[] = []

    for (const file of filesWith('.vue', SRC)) {
      const source = readFileSync(file, 'utf8')
      const name = relative(SRC, file)
      if (!SCRIPT_SETUP.test(source)) offenses.push(`${name}: missing <script setup>`)
      if (COMPONENT_OBJECT.test(source)) offenses.push(`${name}: component object`)
    }

    expect(
      offenses,
      'Use <script setup> in every SFC. A bare setup() option has no component scope, so inject, watch, and onScopeDispose break.',
    ).toEqual([])
  })

  it('keeps `inset` out of inline styles in templates', () => {
    const offenses: string[] = []

    for (const file of filesWith('.vue', SRC)) {
      for (const match of readFileSync(file, 'utf8').matchAll(STYLE_ATTRIBUTE)) {
        const value = match[2] ?? ''
        if (INSET_IN_STYLE.test(value)) offenses.push(`${relative(SRC, file)}: ${value}`)
      }
    }

    expect(
      offenses,
      'No build step rewrites inline styles, and Chrome below 87 drops `inset`. Write `top`, `right`, `bottom`, and `left` instead. The legacy target is Chrome 70.',
    ).toEqual([])
  })
})
