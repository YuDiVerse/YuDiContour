// Puts the app on Cloudflare: `npm run deploy` for visitors, `npm run deploy -- --preview` for a try with its own database.
//
// It checks everything first, says what it will change and asks. The order matters: the database gets its new
// tables before the code that uses them, and the sandbox is there before the app that opens it.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { FIREBASE_API } from '../sandbox/headers.ts'
import { addHosting } from './hosting.ts'
import { PLACES } from './places.ts'
import { PYODIDE_VERSION } from './python-files.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const options = process.argv.slice(2)
const wrong = options.filter(option => option !== '--preview')
if (wrong.length > 0) stop(`Unknown option ${wrong.join(' ')}. There is only --preview`)
const name = options.includes('--preview') ? 'preview' : 'production'
const { app, sandbox, firebase } = PLACES[name]
const database = name === 'preview' ? 'contour-preview' : 'contour'

function stop(message: string): never {
  console.error(`\nStopped: ${message}.`)
  process.exit(1)
}

/** All commands and options are written in this file, so none of them comes from outside. */
function run(command: string, extra: Record<string, string> = {}): void {
  console.log(`\n> ${command}`)
  if (spawnSync(command, { cwd: root, shell: true, stdio: 'inherit', env: { ...process.env, ...extra } }).status !== 0) stop(`"${command}" failed`)
}

function read(command: string): { isGood: boolean; text: string } {
  const { status, stdout } = spawnSync(command, { cwd: root, shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } })
  return { isGood: status === 0, text: stdout }
}

async function confirm(question: string): Promise<void> {
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await lines.question(`\n${question} Write "yes" to go on: `)
  lines.close()
  if (answer.trim() !== 'yes') stop('you did not write "yes", and nothing was changed after the last step above')
}

/** Makes the database at the first deploy, and writes its id into the configuration. The id is no secret. */
function prepareDatabase(): void {
  const path = join(root, 'wrangler.jsonc')
  const found = read('npx wrangler d1 list --json')
  if (!found.isGood) stop('Cloudflare did not give the list of databases')
  const idOf = (text: string) => (JSON.parse(text) as { name: string; uuid: string }[]).find(one => one.name === database)?.uuid
  let id = idOf(found.text)
  if (!id) {
    // People in the EU and the UK can use the app, so their data stays in the EU. This cannot be changed later
    run(`npx wrangler d1 create ${database} --jurisdiction eu`)
    id = idOf(read('npx wrangler d1 list --json').text)
    if (!id) stop('the new database is not in the list')
  }
  const text = readFileSync(path, 'utf8')
  if (text.includes(id)) return
  const entry = `"database_name": "${database}"`
  if (!text.includes(`${entry},`)) stop(`${entry} is missing in wrangler.jsonc`)
  // Also takes the place of an id of a database that does not exist any more
  writeFileSync(path, text.replace(new RegExp(`${entry}(, "database_id": "[^"]*")?`), `${entry}, "database_id": "${id}"`))
  console.log('The id of the database is in wrangler.jsonc now. Commit it.')
}

/** Asks the new address until it answers as it should. A new name can need some minutes to get its certificate. */
async function check(what: string, url: string, isRight: (answer: Response) => boolean | Promise<boolean>): Promise<void> {
  let last = 'no answer'
  for (const end = Date.now() + 5 * 60_000; Date.now() < end; await new Promise(done => setTimeout(done, 5000))) {
    try {
      const answer = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
      if (await isRight(answer)) return console.log(`good  ${what}`)
      last = `status ${answer.status}`
    } catch (error) {
      last = String((error as Error).cause ?? error)
    }
  }
  stop(`${what} is not right at ${url}: ${last}. The new version is live. "npx wrangler rollback --env ${name}" brings the last one back`)
}

const has = (header: string, part: string) => (answer: Response) => answer.ok && (answer.headers.get(header) ?? '').includes(part)

if (!firebase) stop('scripts/places.ts has no Firebase project yet. docs/accounts.md says how to get its values')
if (PLACES.preview.firebase?.project === PLACES.production.firebase?.project) stop('the preview and the real app must not share a Firebase project, see scripts/places.ts')
const commit = read('git rev-parse --short HEAD').text.trim()
if (read('git status --porcelain').text.trim() !== '') stop('there are changes that are not committed')
console.log(`This will put commit ${commit} on ${app} (${name}), with Python on ${sandbox} and the database "${database}".`)

run('npm run --silent verify')
run('npm run --silent build', { VITE_SANDBOX_ORIGIN: sandbox, VITE_FIREBASE_PROJECT: firebase.project, VITE_FIREBASE_KEY: firebase.key, VITE_FIREBASE_DOMAIN: firebase.domain })
addHosting(root, { app, sandbox, signIn: { page: `https://${firebase.domain}`, api: FIREBASE_API }, isHidden: name === 'preview' })

run('npx wrangler whoami')
await confirm(`Deploy ${commit} to ${app} with this account?`)

prepareDatabase()
run(`npx wrangler d1 migrations apply DB --remote --env ${name}`)
run(`npx wrangler deploy --config sandbox/wrangler.jsonc --env ${name}`)
run(`npx wrangler deploy --env ${name} --var FIREBASE_PROJECT:${firebase.project} --var FIREBASE_KEY:${firebase.key}`)

console.log('\nChecking the addresses…')
await check('the app', app, has('content-security-policy', `frame-src ${sandbox} https://${firebase.domain}`))
// Settings of the domain, such as Rocket Loader, can put scripts into the page, which its policy then stops
await check('nothing was added to the page', app, async answer => answer.ok && await answer.text() === readFileSync(join(root, 'dist', 'index.html'), 'utf8'))
await check('a page of the app', `${app}/boards`, has('content-type', 'text/html'))
await check('the API and its database', `${app}/api/health`, async answer => answer.ok && (await answer.json() as { isWorking: boolean }).isWorking)
await check('an account needs a sign-in', `${app}/api/account`, answer => answer.status === 401)
await check('the sandbox', sandbox, has('content-security-policy', `frame-ancestors ${app}`))
const wasm = `${sandbox}/python/${PYODIDE_VERSION}/pyodide.asm.wasm`
await check('Python is compressed', wasm, answer => answer.ok && answer.headers.get('content-encoding') !== null)
await check('Python is kept by the browser', wasm, has('cache-control', 'immutable'))
console.log(`\nDone: ${app}`)
