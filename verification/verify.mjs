import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '..')
const tlaCli = join(repoRoot, 'node_modules', 'tla', 'dist', 'cli.js')
const MODEL_TIMEOUT_MS = 1_800_000
const CONCURRENCY = Math.max(1, Math.min(6, availableParallelism()))

function fail(message) {
  console.error(message)
  process.exit(2)
}

function findModels(dir) {
  const found = []
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.tmp') continue
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) found.push(...findModels(path))
    else if (name.endsWith('.tla.ts')) found.push(path)
  }
  return found
}

function runModel(model) {
  return new Promise((resolve) => {
    const startedAt = Date.now()
    const child = spawn(process.execPath, [tlaCli, model, '-noTE'], {
      cwd: repoRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    let timedOut = false
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, MODEL_TIMEOUT_MS)
    child.on('error', (error) => {
      output += `${error}`
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ model, status: code, timedOut, output, elapsed: Date.now() - startedAt })
    })
  })
}

if (!existsSync(tlaCli)) {
  fail('tla-ts is missing. Run pnpm install from the repo root and rerun.')
}

const models = findModels(here).sort()
if (models.length === 0) fail('No .tla.ts models found under the formal directory.')

let failed = 0
let totalStates = 0
let canonicalCount = 0
let mutantCount = 0
const started = Date.now()

function report({ model, status, timedOut, output, elapsed }) {
  const label = relative(repoRoot, model)
  const isMutant = /-broken\d*\.tla\.ts$/.test(model)
  const counts = output.match(/(\d+) states generated, (\d+) distinct states found/)
  const depth = output.match(/depth of the complete state graph search is (\d+)/)?.[1]
  const skipped = output.match(
    /^tla-ts (?:calls no (\w+): ([^\n]+)|checks (\d+) of the (\d+) functions[^\n]*)$/gm,
  )
  const exit = timedOut ? 'timeout' : status

  if (skipped) {
    for (const line of skipped) console.warn(`  note ${label}: ${line}`)
  }

  if (isMutant) {
    mutantCount += 1
    const rejected = status === 12 && /Error: Invariant \S+ is violated\./.test(output)
    if (rejected) {
      const invariant = output.match(/Error: Invariant (\S+) is violated\./)?.[1]
      console.log(`REJECTED ${label} by ${invariant} (${elapsed}ms)`)
      return
    }
    failed += 1
    console.error(`FAIL ${label}: broken variant was not rejected (exit ${exit}, ${elapsed}ms)`)
    console.error(output.trim().split('\n').slice(-40).join('\n'))
    return
  }

  canonicalCount += 1
  if (status === 0 && counts) {
    totalStates += Number(counts[2])
    console.log(
      `PASS ${label} (${counts[2]} distinct / ${counts[1]} generated, depth ${depth ?? '?'}, ${elapsed}ms)`,
    )
    return
  }

  failed += 1
  console.error(`FAIL ${label} (exit ${exit}, ${elapsed}ms)`)
  console.error(output.trim().split('\n').slice(-40).join('\n'))
}

let cursor = 0
async function work() {
  while (cursor < models.length) {
    const model = models[cursor++]
    report(await runModel(model))
  }
}

await Promise.all(Array.from({ length: Math.min(CONCURRENCY, models.length) }, work))

const formalGate = spawnSync(process.execPath, [join(here, 'renew-payment', 'verify.mjs')], {
  cwd: repoRoot,
  encoding: 'utf8',
  timeout: 300_000,
})
process.stdout.write(formalGate.stdout ?? '')
process.stderr.write(formalGate.stderr ?? '')
if (formalGate.status !== 0) failed += 1

const seconds = ((Date.now() - started) / 1000).toFixed(1)
if (failed > 0) {
  console.error(
    `\n${failed} check(s) failed across ${models.length} tla-ts file(s) in ${seconds}s.`,
  )
  process.exit(1)
}
console.log(
  `\n${canonicalCount} tla-ts model(s) passed, ${mutantCount} broken variant(s) rejected, ${totalStates} distinct states, ${seconds}s.`,
)
