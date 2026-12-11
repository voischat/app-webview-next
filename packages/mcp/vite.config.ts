import { defineConfig } from 'vite-plus'

export default defineConfig({
  test: {
    clearMocks: false,
  },
  pack: {
    deps: {
      resolveDepSubpath: true,
    },
    entry: ['src/index.ts', 'src/cli.ts'],
    dts: {
      generator: 'tsgo',
    },
    exports: true,
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {},
})
