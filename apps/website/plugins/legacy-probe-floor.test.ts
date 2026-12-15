import { describe, expect, it } from 'vite-plus/test'
import { floorProbe } from './legacy-probe-floor'

describe('floorProbe', () => {
  it('gates chrome 70 on Symbol.prototype.description, which ships exactly there', () => {
    expect(floorProbe('chrome 70')).toBe('if(!Symbol(0).description)throw Error()')
  })

  it('gates chrome 64 on the detector itself, whose checks ship at 63/64', () => {
    expect(floorProbe('chrome 64')).toBe('0')
  })

  it('keeps probe bodies quote-free so the single-quoted data-url import stays closed', () => {
    expect(floorProbe('chrome 64')).not.toMatch(/['"`]/)
    expect(floorProbe('chrome 70')).not.toMatch(/['"`]/)
  })

  it('fails the build on an unregistered floor instead of keeping the chrome 105 gate', () => {
    expect(() => floorProbe('chrome 80')).toThrow('no probe registered')
  })
})
