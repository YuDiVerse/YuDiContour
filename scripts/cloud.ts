// The cloud on this computer: the API with its database, and the emulator of the Firebase sign-in.
// Both start empty each time. Nothing here reaches the real services.
//
// `npm run dev` uses it beside the development server. The browser tests run `node scripts/cloud.ts 4330`,
// which serves both builds as Cloudflare does: the app and the API at that port, and the sandbox at the next one.
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { emulatorOf } from '../sandbox/headers.ts'
import { addHosting } from './hosting.ts'
import { copyPython, preparePython } from './python-files.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const packages = createRequire(import.meta.url)
const wrangler = join(dirname(packages.resolve('wrangler/package.json')), 'bin', 'wrangler.js')
const firebase = join(dirname(packages.resolve('firebase-tools/package.json')), 'lib', 'bin', 'firebase.js')
const env = { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', NO_UPDATE_NOTIFIER: '1' }

/**
 * An app that is known here without asking for its address on the internet, for the browser tests and for tools such as
 * MCP Inspector, whose addresses are among these. The real server knows no app before it asks.
 */
const TEST_APP = {
  clientId: 'local-test', clientName: 'Test app', tokenEndpointAuthMethod: 'none', authMethodExplicit: true,
  redirectUris: ['http://127.0.0.1:6276/oauth/callback', 'http://127.0.0.1:6274/oauth/callback', 'http://localhost:6274/oauth/callback'],
  grantTypes: ['authorization_code', 'refresh_token'], responseTypes: ['code'], registrationDate: 0,
}

function start(name: string, args: string[], cwd: string) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const keep = (data: Buffer) => { output = (output + data).slice(-4000) }
  child.stdout.on('data', keep)
  child.stderr.on('data', keep)
  let isOver = false
  child.once('exit', code => {
    if (!isOver) console.error(`The ${name} ended with ${code}:\n${output}`)
    isOver = true
  })
  process.once('exit', () => { isOver = true; child.kill() })
  return { hasEnded: () => isOver, said: () => output }
}

async function answers(name: string, url: string, { hasEnded, said }: ReturnType<typeof start>) {
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise(done => setTimeout(done, 100))) {
    if (hasEnded()) throw new Error(`The ${name} did not start`)
    if (await fetch(url).then(answer => answer.ok, () => false)) return
  }
  throw new Error(`The ${name} does not answer at ${url}:\n${said()}`)
}

/** `app` is the port of the page, with the sandbox at the next one, and `api` the one of the Worker. Outside of development they are the same. */
export async function startCloud({ app, api }: { app: number; api: number }): Promise<void> {
  const folder = join(root, 'node_modules', '.cache', `contour-cloud-${app}`)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  // Without a build there is nothing to serve, but the Worker wants the folder
  mkdirSync(join(root, 'dist'), { recursive: true })

  const emulator = emulatorOf(app)
  writeFileSync(join(folder, 'firebase.json'), JSON.stringify({
    emulators: { auth: { host: '127.0.0.1', port: Number(new URL(emulator).port) }, ui: { enabled: false }, singleProjectMode: true },
  }))
  const users = start('emulator of Firebase', [firebase, 'emulators:start', '--only', 'auth', '--project', 'demo-contour'], folder)

  const config = join(root, 'worker', 'wrangler.local.jsonc')
  const data = join(folder, 'data')
  execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', data, '--config', config], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'] })
  execFileSync(process.execPath, [wrangler, 'kv', 'key', 'put', `client:${TEST_APP.clientId}`, JSON.stringify(TEST_APP), '--binding', 'OAUTH_KV', '--local', '--persist-to', data, '--config', config], { cwd: root, env, stdio: ['ignore', 'ignore', 'pipe'] })
  const worker = start('API', [wrangler, 'dev', '--config', config, '--port', String(api), '--inspector-port', String(app + 5), '--persist-to', data, '--var', `EMULATOR:${emulator}`, '--var', `APP:http://localhost:${app}`, '--var', `SANDBOX:http://localhost:${app + 1}`], root)
  await Promise.all([answers('emulator of Firebase', emulator, users), answers('API', `http://localhost:${api}/api/health`, worker)])
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv[2])
  const sandbox = port + 1
  await preparePython()
  copyPython(join(root, 'dist-sandbox'))
  const emulator = emulatorOf(port)
  addHosting(root, { app: `http://localhost:${port}`, sandbox: `http://localhost:${sandbox}`, signInPage: emulator })
  const files = start('sandbox', [wrangler, 'dev', '--config', join(root, 'sandbox', 'wrangler.jsonc'), '--env', 'preview', '--port', String(sandbox), '--inspector-port', String(port + 6)], root)
  await answers('sandbox', `http://localhost:${sandbox}/`, files)
  await startCloud({ app: port, api: port })
  console.log(`The app runs at http://localhost:${port}`)
}
