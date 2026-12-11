import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { Connect, Plugin, PreviewServer, ViteDevServer } from 'vite-plus'

const CLIENT_PATH = '/__debug/client.js'

export function captureDebugClient(options: { preview: boolean }): Plugin {
  const require = createRequire(import.meta.url)
  const clientTemplate = readFileSync(new URL('./debug-client-bridge.js', import.meta.url), 'utf8')
  const fullClientSource = readFileSync(
    require.resolve('vite-plugin-vois-webview-debug/client'),
    'utf8',
  )
  const embedded = JSON.stringify(fullClientSource)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
  const clientScript = `var voisFullDebugClientSource = ${embedded}\n${clientTemplate}`
  let enabled = false

  const middleware: Connect.NextHandleFunction = (request, response, next) => {
    if (request.method !== 'GET') return next()
    const pathname = new URL(request.url || '/', 'http://localhost').pathname
    if (pathname !== CLIENT_PATH) return next()
    response.setHeader('Content-Type', 'text/javascript; charset=utf-8')
    response.end(clientScript)
  }

  return {
    name: 'vois-capture-debug-client',
    enforce: 'pre',
    config(_config, environment) {
      enabled =
        environment.command === 'serve' && (!environment.isPreview || options.preview === true)
    },
    configureServer(server: ViteDevServer) {
      if (enabled) server.middlewares.use(middleware)
    },
    configurePreviewServer(server: PreviewServer) {
      if (enabled) server.middlewares.use(middleware)
    },
  }
}
