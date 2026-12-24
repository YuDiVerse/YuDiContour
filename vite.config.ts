import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sandboxServer } from './sandbox/server.ts'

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

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), sandboxServer(), sharePages()],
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

