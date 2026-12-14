// Pure argument parsing for eval-android.mjs, extracted so the documented
// invocation forms have tests: index arithmetic next to optional flags has
// produced two regressions (dropped expression when a flag is absent).

export function parseEvalArgs(argv) {
  const args = [...argv]
  const listOnly = args.includes('--list')
  const traceEnabled = args.includes('--trace')
  const skip = new Set()
  let traceDirOverride = null
  let urlFilter = null

  const traceDirFlagIndex = args.indexOf('--trace-dir')
  if (traceDirFlagIndex !== -1) {
    traceDirOverride = args[traceDirFlagIndex + 1] ?? null
    skip.add(traceDirFlagIndex)
    skip.add(traceDirFlagIndex + 1)
  }

  const urlFlagIndex = args.indexOf('--url')
  if (urlFlagIndex !== -1) {
    urlFilter = args[urlFlagIndex + 1] ?? null
    skip.add(urlFlagIndex)
    skip.add(urlFlagIndex + 1)
  }

  const expression = args
    .filter((arg, index) => arg !== '--trace' && arg !== '--list' && !skip.has(index))
    .join(' ')

  return { listOnly, traceEnabled, traceDirOverride, urlFilter, expression }
}
