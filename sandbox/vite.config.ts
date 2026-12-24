import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { pythonPath } from './server.ts'

/** Builds the page and the worker of the sandbox origin. The Python files are added for a release only. */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  define: { __PYTHON_PATH__: JSON.stringify(pythonPath) },
  worker: { format: 'es' },
  build: {
    outDir: '../dist-sandbox', emptyOutDir: true, target: 'es2022', modulePreload: false,
    rolldownOptions: { input: ['index.html', 'embed.html'].map(name => fileURLToPath(new URL(name, import.meta.url))) },
  },
})
