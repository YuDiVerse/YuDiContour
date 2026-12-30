import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { findPackageJSON } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'

/**
 * Writes `licences.txt`: the licences of everything that a visitor downloads. Most of them ask for their text. The
 * packages come from what the build really uses, so nobody has to keep a list.
 */

export interface Package { name: string; version: string; licence: string; text: string }

/** The folder of the package that a file belongs to. */
function folderOf(id: string): string | null {
  const path = id.replaceAll('\\', '/').replace(/^\0/, '').replace(/\?.*$/, '')
  const found = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(path)
  return found && existsSync(join(found[1]!, 'package.json')) ? found[1]! : null
}

function read(folder: string): Package {
  const { name, version, license } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { name: string; version: string; license?: string }
  const files = readdirSync(folder).filter(file => /^(licen[cs]e|copying|notice|ofl)([.-].*)?$/i.test(file) && !/\.(js|ts|json)$/.test(file))
  return { name, version, licence: license ?? 'see below', text: files.map(file => readFileSync(join(folder, file), 'utf8').trim()).join('\n\n') }
}

/** They run in the page of the sandbox. Each of their files has its own licence inside. */
const PYTHON = `Python and its packages

Python code runs with Pyodide (MPL-2.0), which contains Python (PSF licence). Code can load these packages. Each
file that the browser gets has the full licence inside:
NumPy (BSD-3-Clause), SciPy (BSD-3-Clause), SymPy (BSD-3-Clause), mpmath (BSD), pandas (BSD-3-Clause), python-dateutil
(Apache-2.0 and BSD-3-Clause), pytz (MIT), six (MIT), scikit-learn (BSD-3-Clause), joblib (BSD-3-Clause), threadpoolctl
(BSD-3-Clause), OpenBLAS (BSD-3-Clause).
Source code: https://github.com/pyodide/pyodide`

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

export function textOf(packages: readonly Package[]): string {
  const line = '-'.repeat(80)
  const sorted = [...packages].sort((a, b) => a.name.localeCompare(b.name))
  // Some packages name their licence and do not bring its text. The one of Apache is the same for everybody
  const apache = sorted.find(({ licence, text }) => licence === 'Apache-2.0' && /TERMS AND CONDITIONS FOR USE/.test(text))
  const parts = sorted.map(({ name, version, licence, text }) => {
    const instead = licence === 'Apache-2.0' && apache ? `The text of this licence is under ${apache.name}.` : licence === 'MIT' ? `Copyright (c) the authors of ${name}\n\n${MIT}` : ''
    if (!text && !instead) throw new Error(`${name} has no text of its licence (${licence}). Add it in scripts/licences.ts`)
    return `${name} ${version} (${licence})\n\n${text || instead}`
  })
  return ['Contour uses the work of many people. These are the licences of what your browser gets.', PYTHON, ...parts].join(`\n\n${line}\n\n`) + '\n'
}

export const licences = (fileName: string): Plugin => ({
  name: 'contour-licences',
  apply: 'build',
  generateBundle(_, bundle) {
    const ids = Object.values(bundle).flatMap(one => (one.type === 'chunk' ? one.moduleIds : []))
    const folders = new Set(ids.map(folderOf).filter(folder => folder !== null))
    // Fonts and other files that are not code
    for (const id of this.getModuleIds()) {
      const file = id.replace(/\?.*$/, '')
      if (!file.endsWith('.css') || !existsSync(file)) continue
      const folder = folderOf(file)
      if (folder) folders.add(folder)
      // Our own styles import those of the packages, and the build makes one file of them. The check before a push builds in a
      // folder inside of this one, and there the packages are farther up
      else for (const [, name] of readFileSync(file, 'utf8').matchAll(/@import "((?:@[^/"]+\/)?[^./"][^/"]*)/g)) folders.add(join(findPackageJSON(name!, pathToFileURL(file))!, '..'))
    }
    this.emitFile({ type: 'asset', fileName, source: textOf([...folders].map(read)) })
  },
})
