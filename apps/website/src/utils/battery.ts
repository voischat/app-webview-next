export type BatteryReading = { kind: 'level'; percent: number } | { kind: 'charging' }

export function batteryReading(level: number): BatteryReading | null {
  if (level <= 0) return null
  if (level > 100) return { kind: 'charging' }
  return { kind: 'level', percent: level }
}
