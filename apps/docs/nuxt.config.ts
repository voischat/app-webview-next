import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const docsDir = fileURLToPath(new URL('../../docs', import.meta.url))
const docRoutes: string[] = []
const walkDocs = (dir: string, prefix = ''): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      walkDocs(path.join(dir, entry.name), `${prefix}${entry.name}/`)
    } else if (entry.name === '.navigation.md') {
    } else if (entry.name.endsWith('.md')) {
      docRoutes.push(`/${prefix}${entry.name.replace(/\.md$/, '').toLowerCase()}`)
    }
  }
}
walkDocs(docsDir)

export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxt/content'],
  css: ['~/assets/css/main.css'],
  compatibilityDate: '2026-10-13',
  devtools: { enabled: false },
  ui: {
    colors: {
      primary: 'green',
      neutral: 'zinc',
    },
  },
  nitro: {
    prerender: {
      crawlLinks: true,
      routes: ['/', ...docRoutes],
    },
  },
})
