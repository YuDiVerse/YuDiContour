import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 4317)
// The sandbox of each server has the port after it
const devPort = port + 2
// As Cloudflare serves it, see scripts/cloud.ts. It uses the ports up to the sixth after it
const cloudPort = port + 13

// Software WebGL, so 3D can be tested without a GPU. It also repaints the whole page on the
// CPU and makes Pyodide start several times slower, so only the *.3d.spec.ts files use it.
const webgl = {
  testMatch: '**/*.3d.spec.ts',
  use: { launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } },
}

// Tests run against the production build, so run `npm run build` first (`npm run verify` does).
// The most important 3D test also runs against the development server, where React runs every effect twice.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  // Fewer for a computer that has other work to do, see scripts/verify.mjs
  workers: Number(process.env.E2E_WORKERS ?? 5),
  retries: 0,
  timeout: 60_000,
  // All other checks and five browsers use the processor at the same time, so Python can be slow to start
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1280, height: 800 },
    // No tracing: it buffers Pyodide's WebAssembly and stalls the browser for a minute
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: '2d', testIgnore: ['**/*.3d.spec.ts', '**/*.phone.spec.ts', '**/*cloud.spec.ts'] },
    { name: 'cloud', testMatch: '**/*cloud.spec.ts', use: { baseURL: `http://localhost:${cloudPort}` } },
    { name: 'phone', testMatch: '**/*.phone.spec.ts', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: '3d', ...webgl },
    { name: '3d-dev', ...webgl, testMatch: '**/space.3d.spec.ts', grep: /shows what the code/, use: { ...webgl.use, baseURL: `http://localhost:${devPort}` } },
  ],
  webServer: [
    { command: `npx vite preview --host localhost --port ${port} --strictPort`, url: `http://localhost:${port}`, reuseExistingServer: false, timeout: 30_000 },
    { command: `node scripts/cloud.ts ${cloudPort}`, url: `http://localhost:${cloudPort}/api/health`, reuseExistingServer: false, timeout: 90_000 },
    { command: `npx vite --host localhost --port ${devPort} --strictPort`, url: `http://localhost:${devPort}`, reuseExistingServer: false, timeout: 30_000 },
  ],
})
