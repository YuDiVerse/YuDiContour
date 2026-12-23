import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 4317)

// Tests run against the production build, so run `npm run build` first
// (`npm run verify` does). The development server behaves differently.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 3,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1280, height: 800 },
    // No tracing: it buffers Pyodide's WebAssembly and stalls the browser for a minute
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: '2d', testIgnore: '**/*.3d.spec.ts' },
    {
      // Software WebGL, so 3D can be tested without a GPU. It also repaints the whole page on the
      // CPU and makes Pyodide start several times slower, so only the *.3d.spec.ts files use it.
      name: '3d',
      testMatch: '**/*.3d.spec.ts',
      use: { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
})
