import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const API_ORIGIN = 'https://docs.apipost.net'

export const AUTH_KEYS = ['appid', 'et', 'sign', 'token']

export const ENVELOPE_KEYS = ['errcode', 'errmsg', 'data']

export interface ApiSource {
  id: string
  issueId: string
}

export const SOURCES: ApiSource[] = [
  { id: 'subuser', issueId: '6d697c60e879000' },
  { id: 'account', issueId: '6b422693a869000' },
]

export function findSource(id: string): ApiSource | undefined {
  return SOURCES.find((source) => source.id === id)
}

export function defaultDataDir(): string {
  return fileURLToPath(new URL('../../../api-reference/', import.meta.url))
}

export function snapshotPath(source: ApiSource, dataDir = defaultDataDir()): string {
  return join(dataDir, `${source.id}.json`)
}

export function sourceUrl(source: ApiSource): string {
  return `${API_ORIGIN}/docs/detail/${source.issueId}`
}
