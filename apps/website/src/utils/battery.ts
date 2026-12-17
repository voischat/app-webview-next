export type BatteryBars = 1 | 2 | 3 | 4 | 5

export type BatteryReading =
  | { kind: 'level'; percent: number; bars: BatteryBars }
  | { kind: 'charging' }

export function batteryReading(level: number): BatteryReading | null {
  if (level <= 0) return null
  if (level > 100) return { kind: 'charging' }
  // SAFETY: level is 1..100 here, so Math.ceil(level / 20) lands on one 20% band: 1-20 → 1, …, 81-100 → 5.
  return {
    kind: 'level',
    percent: level,
    bars: Math.min(5, Math.max(1, Math.ceil(level / 20))) as BatteryBars,
  }
}
