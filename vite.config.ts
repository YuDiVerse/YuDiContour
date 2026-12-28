import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { sandboxServer } from './sandbox/server.ts'
import { fontParts } from './scripts/fontParts.ts'
import { licences } from './scripts/licences.ts'
import { onlyDocs } from './src/core/code/reference.ts'

/** In development the pages of shared boards are files of Vite. Elsewhere the Worker makes them, see worker/pages.ts. */
const sharePages = (): Plugin => ({
  name: 'contour-share-pages',
  configureServer({ middlewares }) {
    middlewares.use((request, _, next) => {
      if (/^\/(s|embed)\//.test(request.url ?? '')) request.url = '/share.html'
      next()
    })
  },
})

/** The app shows what the drawing functions do. Their code would be a quarter of what the board loads at its start. */
const drawingDocs = (): Plugin => ({
  name: 'contour-drawing-docs',
  enforce: 'pre',
  async load(id) {
    if (!/\/yudimath\/\w+\.py\?raw$/.test(id)) return null
    return `export default ${JSON.stringify(onlyDocs(await readFile(id.replace(/\?raw$/, ''), 'utf8')))}`
  },
})

/** MathJax would bring a second font, for the case that it gets none. */
const oneFont = (): Plugin => ({
  name: 'contour-one-font',
  enforce: 'pre',
  resolveId: id => (id.startsWith('#default-font/') ? fileURLToPath(new URL('src/text/font.ts', import.meta.url)) : null),
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [drawingDocs(), oneFont(), react(), tailwindcss(), sandboxServer(), sharePages(), licences()],
  resolve: { alias: fontParts },
  build: { rolldownOptions: { input: ['index.html', 'share.html'] } },
  // The sandbox has the next port, so another free port would not do
  server: {
    host: true,
    port: 3000,
    strictPort: true,
    // The API of `npm run dev`, see scripts/dev.ts
    proxy: Object.fromEntries(['/api', '/mcp', '/oauth', '/.well-known'].map(path => [path, 'http://127.0.0.1:3002'])),
  },
  preview: { strictPort: true },
})

