#!/usr/bin/env node
/* oxlint-disable anti-slop/no-runtime-typeof -- These scripts classify untyped debug-capture JSON at its boundary, where typeof is the only honest narrowing. */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { LOCAL_CAPTURE_SUBPATH } from '../../../packages/mcp/src/config.ts'
import {
  buildReport,
  classify,
  digestGroups,
  formatRecent,
  formatReport,
  recentEntries,
  renderDetail,
  toRecentJson,
  toReportJson,
  worktreeSlug,
  type DiagClassified,
  type DiagEvent,
} from './diag-core.ts'

type DiagArgs = {
  detail: string | null
  since: string | null
  kind: string | null
  recent: boolean
  recentCount: number
  json: boolean
  digest: boolean
  notify: boolean
}

function localCapturePath(): string {
  return join(process.cwd(), LOCAL_CAPTURE_SUBPATH)
}

function parseArgs(argv: string[]): DiagArgs {
  const args: DiagArgs = {
    detail: null,
    since: null,
    kind: null,
    recent: false,
    recentCount: 10,
    json: false,
    digest: false,
    notify: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--detail') args.detail = argv[(index += 1)] ?? null
    else if (arg === '--since') args.since = argv[(index += 1)] ?? null
    else if (arg === '--kind') args.kind = argv[(index += 1)] ?? null
    else if (arg === '--recent') {
      args.recent = true
      const next = argv[index + 1]
      if (next !== undefined && /^\d+$/.test(next)) {
        args.recentCount = Number(next)
        index += 1
      }
    } else if (arg === '--json') args.json = true
    else if (arg === '--digest') args.digest = true
    else if (arg === '--notify') args.notify = true
    else if (arg.startsWith('--')) {
      console.error(`unknown flag: ${arg}`)
      process.exitCode = 2
    }
  }
  return args
}

function readJsonl(file: string, into: DiagEvent[]): void {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (line.trim() === '') continue
    try {
      const raw = JSON.parse(line)
      if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) into.push(raw)
    } catch {}
  }
}

function loadEvents(mirrorRoot: string): DiagEvent[] {
  const events: DiagEvent[] = []
  let ownMirrored = false
  const slug = worktreeSlug(process.cwd())
  if (existsSync(mirrorRoot)) {
    for (const entry of readdirSync(mirrorRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue
      const file = join(mirrorRoot, entry.name, 'events.jsonl')
      if (entry.name === slug && existsSync(file) && statSync(file).size > 0) ownMirrored = true
      readJsonl(file, events)
    }
  }
  if (!ownMirrored) readJsonl(localCapturePath(), events)
  return events
}

function sinceMs(value: string | null): number | null {
  if (value === null || value === undefined) return null
  const numeric = Number(value)
  if (Number.isFinite(numeric) && String(value).trim() !== '') return numeric
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

function applyFilters(events: DiagEvent[], args: DiagArgs): DiagClassified[] {
  let entries = events
    .map((event) => ({ event, found: classify(event) }))
    .filter((entry): entry is DiagClassified => entry.found !== null)
  const since = sinceMs(args.since)
  if (since !== null) {
    entries = entries.filter(
      (entry) => typeof entry.event.receivedAt === 'number' && entry.event.receivedAt >= since,
    )
  }
  if (args.kind !== null) {
    const kind = args.kind
    entries = entries.filter((entry) => entry.found.category.startsWith(kind))
  }
  if (args.detail !== null) {
    const detail = args.detail
    entries = entries.filter((entry) => entry.found.fingerprint.startsWith(detail))
  }
  return entries
}

function readCheckpoint(stateFile: string, key: string): number {
  try {
    const state = JSON.parse(readFileSync(stateFile, 'utf8'))
    if (typeof state[key] === 'number') return state[key]
  } catch {}
  return 0
}

function webhookUrl(mirrorRoot: string): string | null {
  if (process.env.VOIS_DIAG_WEBHOOK_URL) return process.env.VOIS_DIAG_WEBHOOK_URL
  const file = join(mirrorRoot, 'webhook.json')
  if (!existsSync(file)) return null
  try {
    const config = JSON.parse(readFileSync(file, 'utf8'))
    if (typeof config.url === 'string' && config.url !== '') return config.url
  } catch {}
  return null
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  const mirrorRoot = process.env.VOIS_DEBUG_MIRROR_DIR || join(homedir(), '.vois', 'webview-debug')

  if (args.digest) {
    const stateFile = join(mirrorRoot, '.digest-state.json')
    const lastDigestAt = readCheckpoint(stateFile, 'lastDigestAt')
    const groups = buildReport(loadEvents(mirrorRoot))
    const fresh = digestGroups(groups, lastDigestAt)
    console.log(
      fresh.length === 0
        ? `no new findings since ${new Date(lastDigestAt).toISOString()}`
        : formatReport(fresh),
    )
    mkdirSync(dirname(stateFile), { recursive: true })
    writeFileSync(stateFile, `${JSON.stringify({ lastDigestAt: Date.now() }, null, 2)}\n`)
    return
  }

  if (args.notify) {
    const url = webhookUrl(mirrorRoot)
    if (url === null) return
    const stateFile = join(mirrorRoot, '.notify-state.json')
    const lastNotifyAt = readCheckpoint(stateFile, 'lastNotifyAt')
    const fresh = digestGroups(buildReport(loadEvents(mirrorRoot)), lastNotifyAt)
    if (fresh.length === 0) return
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ newCount: fresh.length, findings: toReportJson(fresh) }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) throw new Error(`webhook responded ${response.status}`)
      mkdirSync(dirname(stateFile), { recursive: true })
      writeFileSync(stateFile, `${JSON.stringify({ lastNotifyAt: Date.now() }, null, 2)}\n`)
    } catch (error) {
      console.error(`diag notify failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
    }
    return
  }

  if (args.recent) {
    const entries = recentEntries(loadEvents(mirrorRoot), args.recentCount)
    console.log(args.json ? JSON.stringify(toRecentJson(entries), null, 2) : formatRecent(entries))
    return
  }

  const entries = applyFilters(loadEvents(mirrorRoot), args)

  if (args.detail !== null) {
    console.log(renderDetail(entries.map((entry) => entry.event)))
    return
  }

  const groups = buildReport(entries.map((entry) => entry.event))
  if (args.json) {
    console.log(JSON.stringify(toReportJson(groups), null, 2))
    return
  }
  if (groups.length === 0) {
    console.log('no findings')
    return
  }
  console.log(formatReport(groups))
}

await main()
