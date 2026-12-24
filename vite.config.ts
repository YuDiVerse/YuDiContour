import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sandboxServer } from './sandbox/server.ts'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), sandboxServer()],
  // The sandbox has the next port, so another free port would not do
  server: {
    host: true,
    port: 3000,
    strictPort: true,
    // The API of `npm run dev`, see scripts/dev.ts
    proxy: { '/api': 'http://127.0.0.1:3002' },
  },
  preview: { strictPort: true },
})

