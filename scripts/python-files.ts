// Puts Pyodide and the Python packages into one folder, and checks every file.
//
// The core comes from the npm package `pyodide`, whose hash is in package-lock.json. The packages are
// downloaded once. Their hashes are in the lock file of that npm package. Nothing here is committed.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

interface Lock { packages: Record<string, { file_name: string; sha256: string; depends: string[] }> }

/** What the code of a user may import, beyond the standard library. */
const OFFERED = ['numpy', 'scipy', 'sympy', 'pandas', 'scikit-learn']
/** For the help of the editor, see sandbox/editor. */
const FOR_HELP = ['jedi']
const CORE = ['pyodide.mjs', 'pyodide.asm.mjs', 'pyodide.asm.wasm', 'python_stdlib.zip']
/** The largest static file that Cloudflare serves. */
const LARGEST = 25 * 1024 * 1024

// Also right in the copy that the pre-push hook makes, which uses the packages of the main folder
const source = dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))
export const PYODIDE_VERSION: string = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8')).version
export const pythonFolder = join(source, '..', '.cache', `yudimath-python-${PYODIDE_VERSION}`)

/** Python for the browser, without the lines that only have a comment. All others keep their number, for the place of a mistake. */
export const withoutComments = (code: string) => code.replace(/^[ \t]*#.*$/gm, '')

const hashOf = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

/** The packages with everything that they need, and a list of only these. With the whole one, Pyodide looks for packages that are not here. */
function ownPackages(): { packages: Lock['packages']; text: string } {
  const lock: Lock = JSON.parse(readFileSync(join(source, 'pyodide-lock.json'), 'utf8'))
  const wanted = new Set<string>()
  const add = (name: string) => {
    if (wanted.has(name)) return
    wanted.add(name)
    lock.packages[name].depends.forEach(add)
  }
  ;[...OFFERED, ...FOR_HELP].forEach(add)
  const packages = Object.fromEntries([...wanted].map(name => [name, lock.packages[name]]))
  return { packages, text: JSON.stringify({ ...lock, packages }) }
}

/**
 * The address of the list. Browsers keep these files for a year, and all others change only together with the version. This one
 * has its hash, because a browser with an older list would not find a package that was added since.
 */
export const lockAddress = (): string => `pyodide-lock.json?${hashOf(Buffer.from(ownPackages().text)).slice(0, 12)}`

/** Other processes can do the same at this moment, so a file appears only when it is complete. */
function put(name: string, data: Uint8Array) {
  if (data.length > LARGEST) throw new Error(`${name} is larger than 25 MiB, which Cloudflare does not serve`)
  const part = join(pythonFolder, `${name}.${process.pid}.part`)
  writeFileSync(part, data)
  renameSync(part, join(pythonFolder, name))
}

/** Gives the folder with all files. After the first time this takes a few milliseconds. */
export async function preparePython(): Promise<string> {
  const { packages, text: ownLock } = ownPackages()
  const lockPath = join(pythonFolder, 'pyodide-lock.json')
  // It is written last, so it says that everything else is there
  if (existsSync(lockPath) && readFileSync(lockPath, 'utf8') === ownLock) return pythonFolder

  mkdirSync(pythonFolder, { recursive: true })
  for (const name of CORE) put(name, readFileSync(join(source, name)))
  await Promise.all(Object.values(packages).map(async ({ file_name: name, sha256 }) => {
    const path = join(pythonFolder, name)
    if (existsSync(path) && hashOf(readFileSync(path)) === sha256) return
    const url = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/${name}`
    const answer = await fetch(url)
    if (!answer.ok) throw new Error(`${url} answered ${answer.status}`)
    const data = Buffer.from(await answer.arrayBuffer())
    if (hashOf(data) !== sha256) throw new Error(`${name} does not have the expected hash`)
    put(name, data)
  }))
  put('pyodide-lock.json', Buffer.from(ownLock))
  return pythonFolder
}

/** Copies the files into the sandbox part of a release, at the address where the worker looks for them. */
export function copyPython(build: string) {
  const target = join(build, 'python', PYODIDE_VERSION)
  mkdirSync(target, { recursive: true })
  const { packages }: Lock = JSON.parse(readFileSync(join(pythonFolder, 'pyodide-lock.json'), 'utf8'))
  for (const name of [...CORE, 'pyodide-lock.json', ...Object.values(packages).map(one => one.file_name)]) {
    copyFileSync(join(pythonFolder, name), join(target, name))
  }
}

// `node scripts/python-files.ts dist-sandbox` adds the files to a build
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  console.log(await preparePython())
  if (process.argv[2]) copyPython(process.argv[2])
}
