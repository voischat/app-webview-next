import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tlaCli = resolve(here, '../../node_modules/tla/dist/cli.js')
const workdir = mkdtempSync(join(tmpdir(), 'vois-renew-payment-'))

function fail(message) {
  console.error(message)
  process.exit(2)
}

function runTla(spec) {
  const result = spawnSync(process.execPath, [tlaCli, spec, '-noTE'], {
    cwd: workdir,
    encoding: 'utf8',
    timeout: 300_000,
  })
  return {
    ok: result.status === 0,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

function summarize(output) {
  const finished = output.match(/\d+ states generated, \d+ distinct states found/)?.[0]
  return finished ?? output.trim().split('\n').at(-1) ?? ''
}

try {
  if (!existsSync(tlaCli)) {
    fail('tla-ts is missing. Run pnpm install from the repo root and rerun.')
  }

  cpSync(join(here, 'RenewPayment.tla'), join(workdir, 'RenewPayment.tla'))
  cpSync(join(here, 'RenewPayment.cfg'), join(workdir, 'RenewPayment.cfg'))

  const model = runTla('RenewPayment.tla')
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

    const caught = runTla('RenewPaymentBroken.tla')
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
