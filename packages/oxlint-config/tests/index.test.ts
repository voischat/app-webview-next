import { describe, expect, it } from 'vite-plus/test'

import manifest from '../package.json' with { type: 'json' }
import plugin, { customPlugin, customRules } from '../src/index.ts'

describe('oxlint-config', () => {
  it('enables every rule the plugin registers', () => {
    const registered = Object.keys(plugin.rules).sort()
    const enabled = Object.keys(customRules)
      .map((name) => name.slice(name.indexOf('/') + 1))
      .sort()

    expect(enabled).toEqual(registered)
  })

  it('loads the plugin through this package name', () => {
    expect(customPlugin.specifier).toBe(manifest.name)
  })
})
