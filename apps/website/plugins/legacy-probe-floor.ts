import type { Plugin } from 'vite-plus'

const CHROME_105_PROBE = 'if(!import.meta.resolve)throw Error("import.meta.resolve not supported")'
const CHROME_64_PROBE = '0'
const CHROME_70_PROBE = 'if(!Symbol(0).description)throw Error()'

export function floorProbe(chromeTarget: string): string {
  const floor = Number(chromeTarget.match(/chrome\s*(\d+)/i)?.[1])
  switch (floor) {
    case 64:
      return CHROME_64_PROBE
    case 70:
      return CHROME_70_PROBE
    default:
      throw new Error(
        `legacy-probe-floor: no probe registered for floor "${chromeTarget}"; extend floorProbe in apps/website/plugins/legacy-probe-floor.ts`,
      )
  }
}

export function legacyProbeFloor(chromeTarget: string): Plugin {
  const probe = floorProbe(chromeTarget)
  const rewrite = (code: string) => code.split(CHROME_105_PROBE).join(probe)
  return {
    name: 'vois-legacy-probe-floor',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.includes(CHROME_105_PROBE) ? rewrite(html) : html
    },
    renderChunk(code) {
      return code.includes(CHROME_105_PROBE) ? { code: rewrite(code), map: null } : null
    },
    generateBundle(_options, bundle) {
      for (const fileName in bundle) {
        const file = bundle[fileName]
        if (file.type === 'chunk' && file.code.includes(CHROME_105_PROBE)) {
          file.code = rewrite(file.code)
        }
      }
    },
  }
}
