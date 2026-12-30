import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { lockAddress, withoutComments } from '../scripts/python-files.ts'
import { pythonPath } from './server.ts'

/** Every visitor loads our Python, and nobody reads its comments there. */
const shortPython = (): Plugin => ({
  name: 'contour-short-python',
  enforce: 'pre',
  async load(id) {
    if (!/\.py\?raw$/.test(id)) return null
    return `export default ${JSON.stringify(withoutComments(await readFile(id.replace(/\?raw$/, ''), 'utf8')))}`
  },
})

/** Builds the page and the worker of the sandbox origin. The Python files are added for a release only. */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  define: { __PYTHON_PATH__: JSON.stringify(pythonPath), __PYTHON_LIST__: JSON.stringify(lockAddress()) },
  worker: { format: 'es', plugins: () => [shortPython()] },
  build: {
    outDir: '../dist-sandbox', emptyOutDir: true, target: 'es2022', modulePreload: false,
    rolldownOptions: { input: ['index.html', 'embed.html'].map(name => fileURLToPath(new URL(name, import.meta.url))) },
  },
})
