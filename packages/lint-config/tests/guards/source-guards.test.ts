import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vite-plus/test'
import {
  CSS_LAYER_PATTERNS,
  UNSUPPORTED_MOTION_PATTERNS,
  blankCssComments,
} from '../../src/template-rules.ts'

const SRC = fileURLToPath(new URL('../../../../apps/website/src/', import.meta.url))
const SCRIPT_SETUP = /<script\s+setup\b/
const COMPONENT_OBJECT = /\bdefineComponent\s*\(|\bsetup\s*\(/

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

  it('keeps CSS files free of layers and layered SDK stylesheets', () => {
    const offenses: string[] = []

    for (const file of filesWith('.css', SRC)) {
      const source = readFileSync(file, 'utf8')
      const name = relative(SRC, file)
      for (const [pattern, messageId] of CSS_LAYER_PATTERNS) {
        if (source.match(pattern)) offenses.push(`${name}: ${messageId}`)
      }
    }

    expect(
      offenses,
      'Chrome below 99 drops every rule inside an @layer block, and @ui-sdk/core/layer.css or web.css ships layered rules with syntax Chrome 70 drops. Write the rules unlayered per docs/engineering/ui-sdk-migration.md.',
    ).toEqual([])
  })

  it('keeps CSS files free of motion syntax Chrome 70 drops', () => {
    const offenses: string[] = []

    for (const file of filesWith('.css', SRC)) {
      const source = blankCssComments(readFileSync(file, 'utf8'))
      const name = relative(SRC, file)
      for (const [pattern, messageId] of UNSUPPORTED_MOTION_PATTERNS) {
        if (source.match(pattern)) offenses.push(`${name}: ${messageId}`)
      }
    }

    expect(
      offenses,
      'Chrome 70 drops @starting-style, @property, linear() easing, scroll/view timelines, discrete transitions, transition: all, and independent translate/scale/rotate (except translate: none). See docs/engineering/motion-ai-kit.md.',
    ).toEqual([])
  })
})
