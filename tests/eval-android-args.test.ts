import { describe, expect, it } from 'vite-plus/test'
import { parseEvalArgs } from '../.agents/skills/verify-vois-compat/scripts/lib/eval-android-args.mjs'

describe('parseEvalArgs', () => {
  it('keeps a bare expression as the whole argv tail', () => {
    expect(parseEvalArgs(['history.length'])).toMatchObject({
      listOnly: false,
      traceEnabled: false,
      traceDirOverride: null,
      urlFilter: null,
      expression: 'history.length',
    })
  })

  it('keeps the expression beside --trace', () => {
    expect(parseEvalArgs(['--trace', 'location.title'])).toMatchObject({
      traceEnabled: true,
      expression: 'location.title',
    })
  })

  it('keeps the expression behind --trace --trace-dir', () => {
    const parsed = parseEvalArgs(['--trace', '--trace-dir', '/tmp/t', 'location.title'])
    expect(parsed).toMatchObject({
      traceEnabled: true,
      traceDirOverride: '/tmp/t',
      expression: 'location.title',
    })
  })

  it('keeps the expression behind --url', () => {
    expect(parseEvalArgs(['--url', '#/devices', 'x'])).toMatchObject({
      urlFilter: '#/devices',
      expression: 'x',
    })
  })

  it('parses every flag together with an expression', () => {
    expect(parseEvalArgs(['--trace', '--trace-dir', '/tmp/t', '--url', '#/x', 'y'])).toMatchObject({
      listOnly: false,
      traceEnabled: true,
      traceDirOverride: '/tmp/t',
      urlFilter: '#/x',
      expression: 'y',
    })
  })

  it('accepts --list with no expression', () => {
    expect(parseEvalArgs(['--list']).listOnly).toBe(true)
  })
})
