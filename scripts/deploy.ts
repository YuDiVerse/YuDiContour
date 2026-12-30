// Puts the app on Cloudflare: `npm run deploy` for visitors, `npm run deploy -- --preview` for a try with its own database.
//
// It checks everything first, says what it will change and asks. The order matters: the database gets its new
// tables before the code that uses them, and the sandbox is there before the app that opens it.
import { spawnSync } from 'node:child_process'
import { lookup, Resolver } from 'node:dns/promises'
import { readFileSync, writeFileSync } from 'node:fs'
import { request, type RequestOptions } from 'node:https'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { unstable_readConfig as readConfig } from 'wrangler'
import { LEGAL, missingLegal } from '../src/features/help/contact.ts'
import { EMBED_PAGE, sandboxHeaders, viewerHeaders } from '../sandbox/headers.ts'
import { addHosting } from './hosting.ts'
import { hasTrial, PLACES } from './places.ts'
import { isLogin, loginHeaders, readToken, TOKEN_FILE } from './previewLogin.ts'
import { PYODIDE_VERSION } from './python-files.ts'

// Wrangler finds the login of a folder by its exact name, and "y:" is not "Y:" for it. Then it takes the default login,
// without a word. The terminal of an editor often starts in "y:"
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase())
const options = process.argv.slice(2)
const wrong = options.filter(option => option !== '--preview')
if (wrong.length > 0) stop(`Unknown option ${wrong.join(' ')}. There is only --preview`)
const name = options.includes('--preview') ? 'preview' : 'production'
const { app, sandbox, firebase } = PLACES[name]
const config = readConfig({ config: join(root, 'wrangler.jsonc'), env: name })
// Another one after a restore, see restore.ts
const database = config.d1_databases[0]!.database_name!
const buckets = config.r2_buckets.map(one => one.bucket_name!)
/** Only the preview has a login in front of it. */
const token = name === 'preview' ? tokenOfChecks() : null

function tokenOfChecks() {
  try {
    return readToken(root)
  } catch (error) {
    return stop(error instanceof Error ? error.message : String(error))
  }
}

function stop(message: string): never {
  console.error(`\nStopped: ${message}.`)
  process.exit(1)
}

/** Without a terminal, the answer to our own question must not end up in one of the commands. */
const input = process.stdin.isTTY ? 'inherit' : 'ignore'

/** All commands and options are written in this file, so none of them comes from outside. */
function run(command: string, extra: Record<string, string> = {}): void {
  console.log(`\n> ${command}`)
  if (spawnSync(command, { cwd: root, shell: true, stdio: [input, 'inherit', 'inherit'], env: { ...process.env, ...extra } }).status !== 0) stop(`"${command}" failed`)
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

/** Everything must land in the account that has the domain, and not in another one of the same person. */
function checkAccount(): void {
  run('npx wrangler whoami')
  const { isGood, text } = read('npx wrangler whoami --json')
  const accounts = isGood ? (JSON.parse(text) as { accounts?: { id: string }[] }).accounts ?? [] : []
  if (!accounts.some(one => one.id === config.account_id)) {
    stop('this login cannot use the account in wrangler.jsonc. Run "npx wrangler auth activate yudiverse-prod" in this folder, see docs/accounts.md')
  }
}

/** Makes the database at the first deploy, and writes its id into the configuration. The id is no secret. */
function prepareDatabase(): void {
  const path = join(root, 'wrangler.jsonc')
  const found = read('npx wrangler d1 list --json')
  if (!found.isGood) stop('Cloudflare did not give the list of databases')
  const idOf = (text: string) => (JSON.parse(text) as { name: string; uuid: string }[]).find(one => one.name === database)?.uuid
  let id = idOf(found.text)
  const known = config.d1_databases[0]?.database_id
  // A new and empty database in place of the one with the accounts would look like a good deploy
  if (known && known !== id) stop(`the database ${known} of wrangler.jsonc is not in this account. If it is really gone, remove its id there to get a new one`)
  if (!id) {
    // People in the EU and the UK can use the app, so their data stays in the EU. This cannot be changed later
    run(`npx wrangler d1 create ${database} --jurisdiction eu --update-config=false`)
    id = idOf(read('npx wrangler d1 list --json').text)
    if (!id) stop('the new database is not in the list')
  }
  const text = readFileSync(path, 'utf8')
  if (text.includes(id)) return
  const entry = `"database_name": "${database}"`
  if (!text.includes(`${entry},`)) stop(`${entry} is missing in wrangler.jsonc`)
  writeFileSync(path, text.replace(entry, `${entry}, "database_id": "${id}"`))
  console.log('The id of the database is in wrangler.jsonc now. Commit it.')
}

/** The same for the storage of the tokens of connected apps. */
function prepareTokens(): void {
  const path = join(root, 'wrangler.jsonc')
  const title = `${config.name}-tokens`
  const idOf = () => {
    const { isGood, text } = read('npx wrangler kv namespace list')
    if (!isGood) stop('Cloudflare did not give the list of KV namespaces')
    return (JSON.parse(text) as { id: string; title: string }[]).find(one => one.title === title)?.id
  }
  let id = idOf()
  const known = config.kv_namespaces[0]?.id
  if (known && known !== id) stop(`the KV namespace ${known} of wrangler.jsonc is not in this account. If it is really gone, remove its id there to get a new one`)
  if (!id) {
    run(`npx wrangler kv namespace create ${title} --jurisdiction eu --update-config=false`)
    id = idOf()
    if (!id) stop('the new KV namespace is not in the list')
  }
  const text = readFileSync(path, 'utf8')
  if (text.includes(id)) return
  // The one of this environment: the first after its name
  const start = text.indexOf(`"${name}": {`)
  const entry = '"binding": "OAUTH_KV"'
  const at = text.indexOf(entry, start)
  if (start < 0 || at < 0) stop(`${entry} is missing in wrangler.jsonc`)
  writeFileSync(path, `${text.slice(0, at)}${entry}, "id": "${id}"${text.slice(at + entry.length)}`)
  console.log('The id of the KV namespace is in wrangler.jsonc now. Commit it.')
}

/** The buckets that are not there yet. Without R2 in the account nothing can be deployed, so this comes before every change. */
function missingBuckets(): string[] {
  const { isGood, text } = read('npx wrangler r2 bucket list --jurisdiction eu')
  if (!isGood) stop('Cloudflare did not give the list of R2 buckets. R2 has to be activated once in the dashboard, see "R2 for the pictures" in docs/accounts.md')
  const there = new Set(text.split('\n').filter(line => line.startsWith('name:')).map(line => line.slice(5).trim()))
  return buckets.filter(bucket => !there.has(bucket))
}

const names = new Resolver({ timeout: 3000, tries: 2 })
names.setServers(['1.1.1.1', '1.0.0.1'])

/**
 * Finds the address of a name at Cloudflare. The router at home can remember for half an hour that a name does not
 * exist, if somebody asked before the first deploy. Where these servers cannot be reached, the computer is asked.
 */
const findAddress: RequestOptions['lookup'] = (host, options, done) => {
  names.resolve4(host).catch(async () => (await lookup(host, { family: 4, all: true })).map(one => one.address)).then(
    found => options.all ? done(null, found.map(address => ({ address, family: 4 }))) : done(null, found[0]!, 4),
    (error: NodeJS.ErrnoException) => done(error, '', 4))
}

interface Answer { status: number; headers: Headers; text: string }

function ask(url: string, encoding: string, withToken = true): Promise<Answer> {
  return new Promise((done, fail) => {
    const asked = request(url, { lookup: findAddress, headers: { 'accept-encoding': encoding, ...withToken && loginHeaders(url, app, token) }, signal: AbortSignal.timeout(20_000) }, answer => {
      const parts: Buffer[] = []
      answer.on('data', (part: Buffer) => parts.push(part)).on('error', fail).on('end', () => {
        const headers = new Headers(Object.entries(answer.headers).map(([name, value]) => [name, String(value)] as [string, string]))
        done({ status: answer.statusCode ?? 0, headers, text: Buffer.concat(parts).toString('utf8') })
      })
    })
    asked.on('error', fail).end()
  })
}

/** Asks the new address until it answers as it should. A new name can need some minutes to get its certificate. */
async function check(what: string, url: string, isRight: (answer: Answer) => boolean, encoding = 'identity'): Promise<void> {
  let last = 'no answer'
  for (const end = Date.now() + 5 * 60_000; Date.now() < end; await new Promise(done => setTimeout(done, 5000))) {
    try {
      const answer = await ask(url, encoding)
      if (isRight(answer)) return console.log(`good  ${what}`)
      last = `status ${answer.status}`
    } catch (error) {
      last = String(error)
    }
  }
  stop(`${what} is not right at ${url}: ${last}. The new version is live. "npx wrangler rollback --env ${name}" brings the last one back`)
}

/** Strangers must not see the preview, and the checks below need to. */
async function checkLogin(): Promise<void> {
  const isClosed = await ask(app, 'identity', false).then(({ status, headers }) => isLogin(status, headers.get('location')), () => null)
  if (isClosed && token) return console.log('good  somebody without a login does not see the preview')
  if (isClosed) stop(`the new version is live, and could not be checked. The preview is behind its login, and ${TOKEN_FILE} with the service token is missing, see docs/accounts.md`)
  if (isClosed === false && token) stop(`the new version is live, and everybody can open ${app}. There is a service token, but Access does not protect the Worker "contour-preview", see docs/accounts.md`)
  console.log(`note  everybody can open ${app}. To close it, follow "The preview behind a login" in docs/accounts.md`)
}

/** Exactly the policy that our code makes, so that nothing between it and the visitor changes who may show a page. */
const hasPolicy = (expected: number, headers: Record<string, string>) => (answer: Answer) =>
  answer.status === expected && answer.headers.get('content-security-policy') === headers['Content-Security-Policy']
const has = (header: string, part: string) => (answer: Answer) => answer.status === 200 && (answer.headers.get(header) ?? '').includes(part)

if (name === 'production' && missingLegal(LEGAL).length > 0) stop(`visitors cannot get this yet. src/features/help/contact.ts lacks ${missingLegal(LEGAL).join(', ')}`)
const commit = read('git rev-parse --short HEAD').text.trim()
if (read('git status --porcelain').text.trim() !== '') stop('there are changes that are not committed')
console.log(`This will put commit ${commit} on ${app} (${name}), with Python on ${sandbox} and the database "${database}".`)

run('npm run --silent verify')
run('npm run --silent build', { VITE_APP_ORIGIN: app, VITE_SANDBOX_ORIGIN: sandbox, VITE_FIREBASE_PROJECT: firebase.project, VITE_FIREBASE_KEY: firebase.key, VITE_FIREBASE_DOMAIN: firebase.domain })
addHosting(root, { app, sandbox, signInPage: `https://${firebase.domain}`, isHidden: name === 'preview' })

checkAccount()
const missing = missingBuckets()
await confirm(`Deploy ${commit} to ${app} with this account?`)

prepareDatabase()
prepareTokens()
// Pictures and copies of the database belong to people too, so they stay in the EU
for (const bucket of missing) run(`npx wrangler r2 bucket create ${bucket} --jurisdiction eu --update-config=false`)
run(`npx wrangler d1 migrations apply DB --remote --env ${name}`)
run(`npx wrangler deploy --config sandbox/wrangler.jsonc --env ${name}`)
run(`npx wrangler deploy --env ${name} --var FIREBASE_PROJECT:${firebase.project} --var FIREBASE_KEY:${firebase.key} --var APP:${app} --var SANDBOX:${sandbox} --var ACCOUNT:${config.account_id}`)

console.log('\nChecking the addresses…')
if (name === 'preview') await checkLogin()
await check('the app', app, has('content-security-policy', `frame-src ${sandbox} https://${firebase.domain}`))
// Settings of the domain, such as Rocket Loader, can put scripts into the page, which its policy then stops
await check('nothing was added to the page', app, answer => answer.status === 200 && answer.text === readFileSync(join(root, 'dist', 'index.html'), 'utf8'))
await check(hasTrial(app) ? 'the trial of the formula editor' : 'visitors get no trial', `${app}/trial`, answer => answer.status === (hasTrial(app) ? 200 : 404))
await check('a page of the app', `${app}/boards`, has('content-type', 'text/html'))
await check('the API and its database', `${app}/api/health`, answer => answer.status === 200 && (JSON.parse(answer.text) as { isWorking: boolean }).isWorking)
// Both come from the Worker, which sets their headers itself. Only the second one may be in the page of somebody else
await check('the page of shared boards', `${app}/s/none`, hasPolicy(404, viewerHeaders(sandbox, null)))
await check('the page for embedded boards', `${app}/embed/none`, hasPolicy(404, viewerHeaders(sandbox, app)))
await check('the gallery', `${app}/api/public/boards`, has('content-type', 'application/json'))
await check('the administration is closed', `${app}/api/admin`, answer => answer.status === 401)
await check('an account needs a sign-in', `${app}/api/account`, answer => answer.status === 401)
await check('an app needs a connection', `${app}/mcp`, ({ status, headers }) => status === 401 && (headers.get('www-authenticate') ?? '').includes(`resource_metadata="${app}/`))
await check('an app finds the sign-in', `${app}/.well-known/oauth-authorization-server`, ({ status, text }) => status === 200 && (JSON.parse(text) as { client_id_metadata_document_supported?: boolean }).client_id_metadata_document_supported === true)
await check('the sandbox', sandbox, has('content-security-policy', `frame-ancestors ${app}`))
await check('the sandbox for embedded boards', `${sandbox}${EMBED_PAGE}`, hasPolicy(200, sandboxHeaders({ embeddedAt: sandbox })))
const wasm = `${sandbox}/python/${PYODIDE_VERSION}/pyodide.asm.wasm`
await check('Python is compressed', wasm, answer => answer.status === 200 && answer.headers.get('content-encoding') !== null, 'gzip, br, zstd')
await check('Python is kept by the browser', wasm, has('cache-control', 'immutable'))
if (name === 'preview') run('npm run --silent check:preview')
console.log(`\nDone: ${app}`)
