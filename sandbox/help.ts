import type { PyodideAPI } from 'pyodide'
import type { PyCallable } from 'pyodide/ffi'
import type { HelpQuestion } from '../src/runtime/protocol'
import source from './editor/_help.py?raw'
import packagesSource from './editor/_packages.py?raw'
import { install } from './session'

/** The help of the editor. It loads when somebody writes code, and in the worker that waits. */

/** What there is to say about each large package, made by `scripts/package-help.ts`. Nobody loads one without a use for it. */
const files = import.meta.glob<string>('./editor/packages/*.json', { query: '?raw', import: 'default' })

export interface Help {
  /** Does the next step of loading. Says whether another one is left. A run can have to wait for one, so all are short. */
  prepare(): Promise<boolean>
  /** Loads what there is to say about a package, so that nobody has to load the package for it. Null when it cannot load. */
  addPackage(name: string): Promise<true | null>
  /** Null when all steps are not done yet. */
  ask(question: HelpQuestion): unknown
  /** Nothing of a text that it has read is left after this. */
  forget(): void
}

/** `whileFetching` opens the way to our own files for the time of its task, see `doors.ts`. */
export function createHelp(python: PyodideAPI, whileFetching: (task: () => Promise<unknown>) => Promise<unknown>): Help {
  let module: { add_package: PyCallable; ask: PyCallable; forget: PyCallable; prepare: PyCallable } | null = null
  let isReady = false
  const steps: (() => unknown)[] = [
    async () => {
      const problems: string[] = []
      await whileFetching(() => python.loadPackage('jedi', { messageCallback: () => {}, errorCallback: text => { problems.push(text) } }))
      if (problems.length > 0) throw new Error(problems.join('\n'))
      install(python, { '_help.py': source, '_packages.py': packagesSource })
    },
    () => python.runPython('import inspect, platform, subprocess, pickle, pydoc'),
    () => python.runPython('import parso.python.tree'),
    () => { module = python.pyimport('yudimath._help') },
  ]
  let done = 0
  return {
    async prepare() {
      const isMore = done < steps.length
      if (isMore) await steps[done]()
      else isReady = !module!.prepare(done - steps.length)
      done++
      return !isReady
    },
    async addPackage(name) {
      const text = await files[`./editor/packages/${name}.json`]?.()
      if (!text || !isReady) return null
      module!.add_package(name, text)
      return true
    },
    ask: question => (isReady ? JSON.parse(module!.ask(JSON.stringify(question)) as string) : null),
    forget: () => { module?.forget() },
  }
}
