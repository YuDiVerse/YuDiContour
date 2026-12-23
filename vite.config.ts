import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sandboxServer } from './sandbox/server.ts'

// https://vitejs.dev/config/
export default defineConfig({
  // Use base path for GitHub Pages, but not for local development
  // Check for GITHUB_PAGES env var (set in GitHub Actions) or use empty for local
  base: process.env.GITHUB_PAGES === 'true' ? '/YuDiMath/' : '/',
  plugins: [react(), tailwindcss(), sandboxServer()],
  // The sandbox has the next port, so another free port would not do
  server: {
    host: true,
    port: 3000,
    strictPort: true,
  },
  preview: { strictPort: true },
})

