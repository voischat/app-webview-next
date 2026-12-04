#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { diffSnapshots, formatSourceDiff, isEmptyDiff } from './diff.ts'
import { fetchShare } from './fetch.ts'
import { formatSearch, formatShow, listEntries, matchEndpoints, selectEndpoints } from './query.ts'
import { createSnapshot, pullSource, readSnapshot } from './snapshot.ts'
import { findSource, SOURCES, type ApiSource } from './sources.ts'

const USAGE = `apipost: pull, diff, and query the ApiPost share snapshots.

Usage:
  apipost pull [--source subuser|account]
  apipost diff [--source subuser|account]
  apipost list [--source subuser|account] [--json]
  apipost show <query> [--source subuser|account] [--json]
  apipost search <query> [--source subuser|account] [--json]

Options:
  --source  Restrict to one share: subuser or account.
  --json    Print machine-readable JSON (list, show, search).
  --help    Print this usage.

Exit codes: 0 success, 1 differences or no matches, 2 usage or pull failure.
`

const COMMANDS = new Set(['pull', 'diff', 'list', 'show', 'search'])

async function main(argv: string[]): Promise<number> {
  let values: { source?: string; json?: boolean; help?: boolean }
  let positionals: string[]
  try {
    const parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        source: { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    })
    values = parsed.values
    positionals = parsed.positionals
  } catch (error) {
    writeError(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`)
    return 2
  }

  if (values.help === true) {
    writeOut(USAGE)
    return 0
  }

  const [command, ...rest] = positionals
  if (command === undefined) return usageError('missing command')
  if (!COMMANDS.has(command)) return usageError(`unknown command: ${command}`)

  let source: ApiSource | undefined
  if (values.source !== undefined) {
    source = findSource(values.source)
    if (source === undefined) return usageError(`unknown source: ${values.source}`)
  }
  const json = values.json === true
  if (json && command !== 'list' && command !== 'show' && command !== 'search') {
    return usageError(`--json does not apply to ${command}`)
  }
  if (command !== 'show' && command !== 'search' && rest.length > 0) {
    return usageError(`${command} takes no positional arguments`)
  }
  if ((command === 'show' || command === 'search') && rest.length === 0) {
    return usageError(`${command} needs a query`)
  }

  const sources = source === undefined ? SOURCES : [source]
  try {
    if (command === 'pull') return await runPull(sources)
    if (command === 'diff') return await runDiff(sources)
    if (command === 'list') return runList(sources, json)
    return runQuery(sources, command, rest.join(' '), json)
  } catch (error) {
    writeError(`failed: ${error instanceof Error ? error.message : String(error)}`)
    return 2
  }
}

async function runPull(sources: ApiSource[]): Promise<number> {
  let code = 0
  for (const source of sources) {
    try {
      const result = await pullSource(source)
      writeError(
        `[${source.id}] ${result.endpointCount} endpoints -> ${result.path} (${result.bytes} bytes)`,
      )
    } catch (error) {
      writeError(`[${source.id}] failed: ${error instanceof Error ? error.message : String(error)}`)
      code = 2
    }
  }
  return code
}

async function runDiff(sources: ApiSource[]): Promise<number> {
  let code = 0
  for (const source of sources) {
    try {
      const live = createSnapshot(source, await fetchShare(source))
      const diff = diffSnapshots(readSnapshot(source), live)
      writeOut(`${formatSourceDiff(source.id, diff)}\n`)
      if (!isEmptyDiff(diff)) code = Math.max(code, 1)
    } catch (error) {
      writeError(`[${source.id}] failed: ${error instanceof Error ? error.message : String(error)}`)
      code = 2
    }
  }
  return code
}

function runList(sources: ApiSource[], json: boolean): number {
  const entries = sources.flatMap((source) => listEntries(readSnapshot(source)))
  if (json) {
    writeOut(`${JSON.stringify(entries, null, 2)}\n`)
    return 0
  }
  for (const entry of entries) writeOut(`${entry.key} - ${entry.name}\n`)
  return 0
}

function runQuery(sources: ApiSource[], command: string, query: string, json: boolean): number {
  const snapshots = sources.map((source) => readSnapshot(source))
  const matches = snapshots.flatMap((snapshot) => matchEndpoints(snapshot, query))
  if (matches.length === 0) {
    writeError(`no endpoint matches "${query}"`)
    return 1
  }

  if (json) {
    writeOut(`${JSON.stringify(selectEndpoints(matches), null, 2)}\n`)
    return 0
  }

  const shared = snapshots[0].shared
  writeOut(`${command === 'show' ? formatShow(matches, shared) : formatSearch(matches)}\n`)
  return 0
}

function usageError(message: string): number {
  writeError(`${message}\n\n${USAGE}`)
  return 2
}

function writeOut(text: string): void {
  process.stdout.write(text)
}

function writeError(text: string): void {
  process.stderr.write(`${text}\n`)
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  writeError(`failed: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
