import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite'
import { preparePython, pythonFolder, PYODIDE_VERSION } from '../scripts/python-files.ts'
import { appHeaders, EMBED_PAGE, emulatorOf, FOR_ALL, sandboxHeaders } from './headers.ts'

/**
 * Serves the sandbox during development and for the tests. It is another origin, so it is another
 * port: the one after the port of the app.
 */

const root = fileURLToPath(new URL('..', import.meta.url))
export const pythonPath = `/python/${PYODIDE_VERSION}/`

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.wasm': 'application/wasm', '.zip': 'application/zip', '.whl': 'application/zip',
}

function serve(folder: string, port: number): Promise<Server> {
  const server = createServer((request, response) => {
    // The app is on the same computer, whatever name the browser uses for it
    const name = (request.headers.host ?? 'localhost').replace(/:\d+$/, '')
    const path = new URL(request.url ?? '/', 'http://sandbox').pathname
    const headers = sandboxHeaders(path === EMBED_PAGE ? { embeddedAt: `http://${name}:${port}` } : { app: `http://${name}:${port - 1}` })
    const isPython = path.startsWith(pythonPath)
    const top = resolve(isPython ? pythonFolder : folder)
    const file = join(top, decodeURIComponent(isPython ? path.slice(pythonPath.length) : path === '/' ? 'index.html' : path === EMBED_PAGE ? 'embed.html' : path))
    if (!file.startsWith(top + sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, headers).end()
      return
    }
    response.writeHead(200, {
      ...headers, ...extname(file) !== '.html' && FOR_ALL, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Content-Length': statSync(file).size,
      // The version is in the path, and the hash of the list of packages in its address, so these never change
      'Cache-Control': isPython ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    createReadStream(file).pipe(response)
  })
  return new Promise((done, fail) => {
    server.once('error', fail)
    server.listen(port, () => done(server))
  })
}

const configFile = join(root, 'sandbox', 'vite.config.ts')

export function sandboxServer(): Plugin {
  return {
    name: 'yudimath-sandbox',

    async configureServer({ config, httpServer }) {
      if (process.env.VITEST) return
      await preparePython()
      const port = (config.server.port ?? 3000) + 1
      // Each server has its own folder, because the tests run one next to the server of the user
      const outDir = join(pythonFolder, '..', `yudimath-sandbox-${port}`)
      const watcher = await build({ configFile, logLevel: 'warn', build: { outDir, watch: {}, minify: false, emptyOutDir: true } })
      const server = await serve(outDir, port)
      httpServer?.once('close', () => {
        server.close()
        if ('close' in watcher) void watcher.close()
      })
    },

    async configurePreviewServer({ config, httpServer }) {
      await preparePython()
      const port = (config.preview.port ?? 4173) + 1
      const server = await serve(join(root, 'dist-sandbox'), port)
      httpServer.once('close', () => server.close())
      const names = [`http://localhost:${port}`, `http://127.0.0.1:${port}`].join(' ')
      Object.assign(config.preview.headers ??= {}, appHeaders(names, emulatorOf(port - 1)))
    },
  }
}
