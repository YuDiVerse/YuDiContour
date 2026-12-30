// Writes what the editor knows about the large packages into sandbox/editor/packages: `node scripts/package-help.ts`.
//
// The browser does not load these packages for a question, so their names, arguments and descriptions are in files
// of their own. Run this after an update of Pyodide. A test says when it was forgotten.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { preparePython, pythonFolder } from './python-files.ts'

const NAMES: Record<string, string> = { scipy: 'scipy', sympy: 'sympy', pandas: 'pandas', sklearn: 'scikit-learn' }
const here = (path: string) => new URL(path, import.meta.url)

async function make(root: string) {
  const { loadPyodide } = await import(pathToFileURL(`${pythonFolder}/pyodide.mjs`).href) as typeof import('pyodide')
  const python = await loadPyodide({ indexURL: pythonFolder, packageBaseUrl: pythonFolder, stderr: () => {} })
  await python.loadPackage(['numpy', 'jedi', NAMES[root]], { messageCallback: () => {} })
  // The help of the editor alone, without the drawing functions around it
  python.runPython('import sys, types; sys.modules["yudimath"] = types.ModuleType("yudimath"); sys.modules["yudimath"].__path__ = ["/help"]; sys.modules["yudimath._run"] = types.ModuleType("yudimath._run"); sys.modules["yudimath"]._run = sys.modules["yudimath._run"]; sys.path.insert(0, "/help")')
  python.FS.mkdir('/help')
  for (const name of ['_help.py', '_packages.py']) python.FS.writeFile(`/help/${name}`, readFileSync(here(`../sandbox/editor/${name}`), 'utf8'))
  python.runPython(readFileSync(here('package_help.py'), 'utf8'))
  const text = python.runPython(`make(${JSON.stringify(root)})`) as string
  writeFileSync(here(`../sandbox/editor/packages/${root}.json`), text + '\n')
  const kilobytes = (data: { length: number }) => `${(data.length / 1024).toFixed(0)} KB`
  console.log(`${root}: ${kilobytes(Buffer.from(text))}, ${kilobytes(gzipSync(text))} with gzip, ${kilobytes(brotliCompressSync(text))} with Brotli`)
}

const root = process.argv[2]
if (root) await make(root)
else {
  await preparePython()
  // One process for each, because every package needs seconds
  await Promise.all(Object.keys(NAMES).map(name => new Promise<void>((done, fail) => {
    spawn(process.execPath, [fileURLToPath(import.meta.url), name], { stdio: 'inherit' }).on('exit', code => (code === 0 ? done() : fail(new Error(`${name} failed`))))
  })))
}
