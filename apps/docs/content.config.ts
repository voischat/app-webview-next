import { fileURLToPath } from 'node:url'
import { defineCollection, defineContentConfig } from '@nuxt/content'

const docsDir = fileURLToPath(new URL('../../docs', import.meta.url))

export default defineContentConfig({
  collections: {
    docs: defineCollection({
      type: 'page',
      source: {
        cwd: docsDir,
        include: '**/*.md',
      },
    }),
  },
})
