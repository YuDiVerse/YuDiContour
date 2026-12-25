// Makes a new database of a weekly copy, see worker/backup.ts: `npm run restore -- --preview`, or with a day as `2027-01-03`.
//
// It never touches the database that is in use. At the end it says how the app gets the new one. docs/operations.md has
// the whole way, and Time Travel, which is better for a mistake of the last days.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unstable_readConfig as readConfig } from 'wrangler'
import { COPIED, folderOf, NEWEST, type Copy, type Newest } from '../worker/backup.ts'
import { ORDER, REPAIRS, rulesOf, statementsOf } from './restoreSql.ts'

// The login of wrangler belongs to the exact name of the folder, see deploy.ts
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/^[a-z]:/, drive => drive.toUpperCase())
const options = process.argv.slice(2)
const name = options.includes('--preview') ? 'preview' : 'production'
const [day, ...wrong] = options.filter(option => option !== '--preview')
if (wrong.length > 0 || (day !== undefined && !/^\d{4}-\d\d-\d\d$/.test(day))) stop('Only --preview and one day such as 2027-01-03 are allowed')
const config = readConfig({ config: join(root, 'wrangler.jsonc'), env: name })
const bucket = config.r2_buckets.find(one => one.binding === 'BACKUPS')!.bucket_name!
const folder = mkdtempSync(join(tmpdir(), 'contour-restore-'))
// It has the data of people
process.once('exit', () => rmSync(folder, { recursive: true, force: true }))

function stop(message: string): never {
  console.error(`\nStopped: ${message}.`)
  process.exit(1)
}

/** All parts come from this file, from the configuration, or were checked. */
function wrangler(command: string): string {
  const { status, stdout, stderr } = spawnSync(`npx wrangler ${command}`, { cwd: root, shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8, env: { ...process.env, WRANGLER_HIDE_BANNER: 'true' } })
  if (status !== 0) stop(`"wrangler ${command}" failed:\n${stdout}\n${stderr}`)
  return stdout
}

function fetchText(key: string): string {
  const file = join(folder, 'part')
  wrangler(`r2 object get "${bucket}/${key}" --file "${file}" --remote --jurisdiction eu`)
  return readFileSync(file, 'utf8')
}

const started = Date.now()
const date = day ?? (JSON.parse(fetchText(NEWEST)) as Newest).date
const copy = JSON.parse(fetchText(`${folderOf(date)}/about.json`)) as Copy
if (copy.next !== null) stop(`the copy of ${date} is not complete`)
if (copy.files.some(file => !(file.table in COPIED) || !/^[a-z_]+-\d{5}\.jsonl$/.test(file.name))) stop('the copy names files that no copy has')
console.log(`The copy of ${date} has ${copy.files.length} files.`)

const migrations = readdirSync(join(root, 'worker/migrations')).sort().map(file => readFileSync(join(root, 'worker/migrations', file), 'utf8'))
const rules = rulesOf(migrations)
// The checks of what belongs together run at the end of the file
const statements = [...migrations, ...rules.off, 'PRAGMA defer_foreign_keys = on;']
for (const table of ORDER) for (const file of copy.files.filter(one => one.table === table)) statements.push(...statementsOf(table, fetchText(`${folderOf(date)}/${file.name}`)))
statements.push(...REPAIRS, ...rules.on)
// So the next deploy knows that these are done
statements.push('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);',
  ...readdirSync(join(root, 'worker/migrations')).sort().map(file => `INSERT INTO d1_migrations (name) VALUES ('${file}');`))
const file = join(folder, 'all.sql')
writeFileSync(file, statements.join('\n'))

const database = `${config.d1_databases[0]!.database_name!}-${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}`
wrangler(`d1 create ${database} --jurisdiction eu --update-config=false`)
const id = (JSON.parse(wrangler('d1 list --json')) as { name: string; uuid: string }[]).find(one => one.name === database)?.uuid
if (!id) stop('the new database is not in the list')
console.log(`Filling the new database ${database}…`)
wrangler(`d1 execute ${database} --remote --yes --file "${file}"`)
const counts = JSON.parse(wrangler(`d1 execute ${database} --remote --json --command "SELECT ${Object.keys(COPIED).map(table => `(SELECT COUNT(*) FROM ${table}) AS ${table}`).join(', ')}"`)) as { results: Record<string, number>[] }[]
console.log('\nRows in the copy, and in the new database. A few less are right, when people worked while the copy was made:')
for (const table of Object.keys(COPIED)) console.log(`  ${table}: ${copy.files.filter(one => one.table === table).reduce((sum, one) => sum + one.rows, 0)}, ${counts[0]!.results[0]![table]}`)
console.log(`
Done in ${Math.round((Date.now() - started) / 1000)} seconds. The app still uses the old database. To use this one, put this into wrangler.jsonc at "${name}", commit it and deploy:

  "database_name": "${database}", "database_id": "${id}"
`)
