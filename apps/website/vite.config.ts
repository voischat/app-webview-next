import { homedir } from 'node:os'
import { join } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite-plus'
import { minify, transformWithOxc, type Plugin } from 'vite-plus'
import vue from '@vitejs/plugin-vue'
import unocss from 'unocss/vite'
import legacy from '@vitejs/plugin-legacy'
import VueRouter from 'vue-router/vite'
import vueDevtools from 'vite-plugin-vue-devtools'
import { voisBridgeAuth } from '@vois/webview-bridge/vite'
import packageJson from './package.json' with { type: 'json' }
import { captureDebugClient } from './plugins/capture-debug-client.ts'
import { debugCaptureMirror } from './plugins/debug-capture-mirror.ts'
import { legacyProbeFloor } from './plugins/legacy-probe-floor.ts'
import { vconsoleDev } from './plugins/vconsole-dev.ts'

async function webviewDebugPlugin(preview: boolean) {
  try {
    const { voisWebviewDebug } = await import('vite-plugin-vois-webview-debug')
    return voisWebviewDebug({ preview })
  } catch {
    console.warn('[vite] vite-plugin-vois-webview-debug not installed; WebView debug disabled')
    return undefined
  }
}

function downlevelChunks(target: string): Plugin {
  return {
    name: 'vois-downlevel-chunks',
    enforce: 'post',
    async renderChunk(code, chunk) {
      const lowered = await transformWithOxc(code, chunk.fileName, { target })
      const compacted = await minify(chunk.fileName, lowered.code, {
        module: true,
        compress: { target },
      })
      if (compacted.errors.length > 0) {
        throw new Error(
          `oxc minify failed for ${chunk.fileName}: ${compacted.errors.map((error) => error.message).join('; ')}`,
        )
      }
      return { code: compacted.code, map: null }
    },
  }
}

const WEILA_SDK_ASSETS_DIR = join(import.meta.dirname, 'src/vendor/weila-sdk-core/assets')

const WEILA_SDK_ASSET_MIME = {
  '.wav': 'audio/wav',
  '.wasm': 'application/wasm',
} satisfies Record<string, string>

function weilaSdkAssets(): Plugin {
  const fileNames = readdirSync(WEILA_SDK_ASSETS_DIR)
  return {
    name: 'vois-weila-sdk-assets',
    configureServer(server) {
      server.middlewares.use('/assets', (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].split('/').pop() ?? ''
        const extension = name.slice(name.lastIndexOf('.'))
        if (!fileNames.includes(name) || !(extension in WEILA_SDK_ASSET_MIME)) return next()
        // SAFETY: the `in` guard above proved `extension` is a MIME map key.
        res.setHeader(
          'Content-Type',
          WEILA_SDK_ASSET_MIME[extension as keyof typeof WEILA_SDK_ASSET_MIME],
        )
        res.end(readFileSync(join(WEILA_SDK_ASSETS_DIR, name)))
      })
    },
    generateBundle() {
      for (const name of fileNames) {
        this.emitFile({
          type: 'asset',
          fileName: `assets/${name}`,
          source: readFileSync(join(WEILA_SDK_ASSETS_DIR, name)),
        })
      }
    },
  }
}

const voisConfigDir = join(homedir(), '.vois')

export default defineConfig(async ({ isPreview, command, mode }) => {
  const env = loadEnv(mode, voisConfigDir, 'VITE_')
  const apiTarget = env.VITE_API_TARGET || 'https://api.voischat.cn'
  const chromeTarget = process.env.VOIS_CHROME_TARGET || 'chrome 70'
  const chromeEsbuildTarget = chromeTarget.replace(/\s+/g, '')

  if (command === 'build') {
    for (const name of [
      'VITE_APP_ID',
      'VITE_APP_KEY',
      'VITE_AMAP_KEY',
      'VITE_AMAP_SECURITY_CODE',
    ] as const) {
      if (!env[name]) {
        throw new Error(
          `${name} is required for build; set it in ${join(voisConfigDir, '.env')} (see .env.example)`,
        )
      }
    }
  }

  const debugPreview = process.argv.includes('--debug')
  const webviewDebug = await webviewDebugPlugin(debugPreview)

  return {
    base: './',
    define: {
      'import.meta.env.APP_VERSION': JSON.stringify(packageJson.version),
    },
    build: {
      target: chromeEsbuildTarget,
      cssTarget: chromeEsbuildTarget,
    },
    envDir: voisConfigDir,
    test: {
      server: {
        deps: {
          inline: ['@vois/weila-sdk-ui'],
        },
      },
    },
    optimizeDeps: {
      rolldownOptions: { transform: { target: ['es2015', chromeEsbuildTarget] } },
    },
    server: {
      host: true,
      port: 3021,
      forwardConsole: true,
      proxy: {
        '/v2': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/voischat': {
          target: apiTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
    preview: {
      host: true,
      port: 5173,
      proxy: {
        '/v2': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/voischat': {
          target: apiTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
    plugins: [
      weilaSdkAssets(),
      ...(isPreview ? [vconsoleDev()] : []),
      voisBridgeAuth({ apiBase: process.env.VOIS_BRIDGE_API_BASE || apiTarget }),
      ...(webviewDebug
        ? [
            debugCaptureMirror({ preview: debugPreview }),
            captureDebugClient({ preview: debugPreview }),
          ]
        : []),
      webviewDebug,
      vueDevtools(),
      VueRouter({ dts: 'src/route-map.d.ts' }),
      vue(),
      unocss(),
      legacy({
        targets: [chromeTarget],
        modernTargets: [chromeTarget],
        modernPolyfills: true,
      }),
      legacyProbeFloor(chromeTarget),
      ...(chromeTarget === 'chrome 83' ? [] : [downlevelChunks(chromeEsbuildTarget)]),
    ],
    resolve: {
      alias: {
        '~/': '/src/',
        '@vois/weila-sdk-core': '/src/vendor/weila-sdk-core/sdk.mjs',
        'ali-oss': '/src/vendor/weila-sdk-core/stubs/ali-oss.ts',
      },
    },
  }
})
