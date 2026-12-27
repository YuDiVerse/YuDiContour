import { readdirSync, readFileSync } from 'node:fs'
import { loadPyodide } from 'pyodide'
import { createHelp } from '../../sandbox/help'
import { createSession } from '../../sandbox/session'
import type { SeenIn } from '../../src/runtime/protocol'
import { preparePython, pythonFolder, withoutComments } from '../../scripts/python-files'

/** The real Python with the real package, in Node, and without its comments, as visitors get it. */

const SOURCES = new URL('../../sandbox/python/yudimath/', import.meta.url)
const DATASETS = new URL('../../sandbox/datasets/', import.meta.url)

export async function startPython() {
  await preparePython()
  const python = await loadPyodide({ indexURL: pythonFolder, packageBaseUrl: pythonFolder })
  await python.loadPackage('numpy', { messageCallback: () => {} })
  const names = readdirSync(SOURCES).filter(name => name.endsWith('.py'))
  const files = Object.fromEntries(names.map(name => [name, withoutComments(readFileSync(new URL(name, SOURCES), 'utf8'))]))
  const datasets = Object.fromEntries(readdirSync(DATASETS).map(name => [name.replace('.csv', ''), readFileSync(new URL(name, DATASETS), 'utf8')]))
  return { python, session: createSession(python, files, datasets) }
}

/** The help of the editor, in a Python of its own or in one that runs code too. */
export const startHelp = (python: Awaited<ReturnType<typeof startPython>>['python']) => createHelp(python, task => task())

/** A square frame of 1200 pixels that shows -10 to 10. */
export const VIEW_2D: SeenIn = {
  mode: '2d',
  seen: { toScreen: { origin: [600, 600], basis: [[60, 0], [0, -60]] }, visible: { min: [0, 0], max: [1200, 1200] } },
}

export const VIEW_3D: SeenIn = {
  mode: '3d',
  seen: { toScreen: { origin: [0, 0, 0], basis: [[60, 0, 0], [0, 60, 0], [0, 0, 60]] }, visible: { min: [-1200, -1200, -1200], max: [1200, 1200, 1200] } },
}
