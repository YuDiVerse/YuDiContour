import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fontParts } from './scripts/fontParts.ts'

export default defineConfig({
  plugins: [react()],
  // Only the runtime of Cloudflare has this module
  resolve: { alias: { ...fontParts, 'cloudflare:workers': fileURLToPath(new URL('tests/worker/cloudflare.ts', import.meta.url)) } },
  test: {
    server: { deps: { inline: ['@cloudflare/workers-oauth-provider'] } },
    globals: true,
    css: true,
    // One slow file sets the total time, so more workers only take memory from the browser tests
    maxWorkers: 8,
    projects: [
      {
        extends: true,
        test: {
          name: 'page',
          environment: 'jsdom',
          setupFiles: './tests/setup.ts',
          include: ['tests/**/*.test.{ts,tsx}'],
          exclude: ['tests/core/**', 'tests/sandbox/**', 'tests/worker/**', 'tests/sync/**'],
        },
      },
      {
        extends: true,
        test: {
          // Without a page, which is faster and shows that the maths does not depend on the browser.
          // A file that needs a page starts with `// @vitest-environment jsdom`.
          name: 'node',
          environment: 'node',
          // Some contour tests calculate for seconds, and the other checks use the processor at the same time
          testTimeout: 30_000,
          include: ['tests/core/**/*.test.ts', 'tests/sandbox/**/*.test.ts', 'tests/worker/**/*.test.ts', 'tests/sync/**/*.test.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'tests/',
        '**/*.d.ts',
        '**/*.config.*',
        '**/mockData',
        'dist/',
      ],
    },
  },
})

