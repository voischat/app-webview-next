import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Origin both shares are published on. */
export const API_ORIGIN = 'https://docs.apipost.net'

/** Query keys every endpoint carries; the snapshot drops them as shared auth. */
export const AUTH_KEYS = ['appid', 'et', 'sign', 'token']

/** Response rows every example repeats; the snapshot drops them as the envelope. */
export const ENVELOPE_KEYS = ['errcode', 'errmsg', 'data']

/** One ApiPost share this package tracks. */
export interface ApiSource {
  id: string
  issueId: string
}

/** The two shares the app consumes. */
export const SOURCES: ApiSource[] = [
  { id: 'subuser', issueId: '6d697c60e879000' },
  { id: 'account', issueId: '6b422693a869000' },
]

/** Looks up a share by its short name, as `--source` takes it. */
export function findSource(id: string): ApiSource | undefined {
  return SOURCES.find((source) => source.id === id)
}

/** `api-reference/` at the repo root, resolved from this package, not cwd. */
export function defaultDataDir(): string {
  return fileURLToPath(new URL('../../../api-reference/', import.meta.url))
}

/** Committed snapshot path for one share. */
export function snapshotPath(source: ApiSource, dataDir = defaultDataDir()): string {
  return join(dataDir, `${source.id}.json`)
}

/** Public share URL recorded as the snapshot's `source`. */
export function sourceUrl(source: ApiSource): string {
  return `${API_ORIGIN}/docs/detail/${source.issueId}`
}
