import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const TLC_TOOL =
  'http:tla2tools[url=https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar,checksum=sha256:936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88]@1.7.4'
const JAVA_TOOL = 'java@temurin-25'

function mise(...args) {
  return execFileSync('mise', args, { encoding: 'utf8' }).trim()
}

function fail(message) {
  console.error(message)
  process.exit(2)
}

function toolPath(tool) {
  try {
    return mise('where', tool)
  } catch {
    console.log(`Installing ${tool} with mise. The first run needs network access.`)
    mise('install', tool)
    return mise('where', tool)
  }
}

try {
  mise('--version')
} catch {
  fail('mise is required for the TLA+ gate. Install it from https://mise.jdx.dev and rerun.')
}

const jar = join(toolPath(TLC_TOOL), 'tla2tools.jar')
const java = mise('which', 'java', '--tool', JAVA_TOOL)
const workdir = mkdtempSync(join(tmpdir(), 'vois-renew-payment-'))

function runTlc(spec, config, metaDir) {
  try {
    const output = execFileSync(
      java,
      [
        '-cp',
        jar,
        'tlc2.TLC',
        '-workers',
        '1',
        '-metadir',
        join(workdir, metaDir),
        '-config',
        config,
        spec,
      ],
      { cwd: workdir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    )
    return { ok: true, output }
  } catch (error) {
    return {
      ok: false,
      output: `${error.stdout ?? ''}${error.stderr ?? ''}`,
    }
  }
}

function summarize(output) {
  const finished = output.match(/\d+ states generated, \d+ distinct states found/)?.[0]
  return finished ?? output.trim().split('\n').at(-1) ?? ''
}

try {
  cpSync(join(here, 'RenewPayment.tla'), join(workdir, 'RenewPayment.tla'))
  cpSync(join(here, 'RenewPayment.cfg'), join(workdir, 'RenewPayment.cfg'))

  const model = runTlc('RenewPayment.tla', 'RenewPayment.cfg', 'states-main')
  if (!model.ok) {
    console.error(model.output)
    fail('RenewPayment violates an invariant.')
  }
  console.log(`RenewPayment: ${summarize(model.output)}`)

  const spec = readFileSync(join(here, 'RenewPayment.tla'), 'utf8')
  const mutations = [
    {
      name: 'pay guard removed',
      find: /EnterPaying ==\r?\n  \/\\ phase \\notin Busy/,
      replace: 'EnterPaying ==',
      invariant: 'NoDoublePay',
    },
    {
      name: 'create guard removed',
      find: /Start ==\r?\n  \/\\ phase \\notin Busy/,
      replace: 'Start ==',
      invariant: 'NoDoubleCreate',
    },
  ]

  for (const mutation of mutations) {
    if (!mutation.find.test(spec)) fail(`Cannot build the broken variant: ${mutation.name}.`)
    const broken = spec
      .replace('MODULE RenewPayment', 'MODULE RenewPaymentBroken')
      .replace(mutation.find, mutation.replace)
    writeFileSync(join(workdir, 'RenewPaymentBroken.tla'), broken)
    cpSync(join(here, 'RenewPayment.cfg'), join(workdir, 'RenewPaymentBroken.cfg'))

    const caught = runTlc(
      'RenewPaymentBroken.tla',
      'RenewPaymentBroken.cfg',
      `states-${mutation.name}`,
    )
    const namesInvariant = new RegExp(mutation.invariant).test(caught.output)
    if (caught.ok || !namesInvariant) {
      console.error(caught.output)
      fail(`The broken variant (${mutation.name}) was not rejected by ${mutation.invariant}.`)
    }
    console.log(`Broken variant (${mutation.name}): rejected by ${mutation.invariant}.`)
  }
} finally {
  rmSync(workdir, { recursive: true, force: true })
}
