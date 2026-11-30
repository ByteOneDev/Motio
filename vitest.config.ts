import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': resolve('src/renderer/src'), '@cutio': resolve('cutio/src/renderer/src'), '@grafio': resolve('grafio/src/renderer/src') } },
  test: { include: ['src/**/*.test.ts', 'cutio/src/**/*.test.ts', 'grafio/src/**/*.test.ts'], environment: 'node' },
})
