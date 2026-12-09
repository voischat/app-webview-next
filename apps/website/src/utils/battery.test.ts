import { describe, expect, it } from 'vite-plus/test'
import { batteryReading } from './battery'

describe('batteryReading', () => {
  it('hides an expired reading instead of showing 0%', () => {
    expect(batteryReading(0)).toBeNull()
  })

  it('returns the level for a percentage reading', () => {
    expect(batteryReading(1)).toEqual({ kind: 'level', percent: 1 })
    expect(batteryReading(100)).toEqual({ kind: 'level', percent: 100 })
  })

  it('treats a reading above 100 as charging', () => {
    expect(batteryReading(101)).toEqual({ kind: 'charging' })
    expect(batteryReading(150)).toEqual({ kind: 'charging' })
  })
})
