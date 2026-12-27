import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { withoutComments } from '../../scripts/python-files'
import { startPython } from './python'

const { python } = await startPython()

it('ships Python that means the same as the files, on the same lines', () => {
  const same = python.runPython(`
import ast
lambda full, short: ast.dump(ast.parse(full), include_attributes=True) == ast.dump(ast.parse(short), include_attributes=True)`) as (full: string, short: string) => boolean
  const files = ['yudimath', '../editor'].flatMap(folder =>
    readdirSync(`sandbox/python/${folder}`).filter(name => name.endsWith('.py')).map(name => `sandbox/python/${folder}/${name}`))
  expect(files.length).toBeGreaterThan(10)
  let shorter = 0
  for (const file of files) {
    const full = readFileSync(file, 'utf8')
    const short = withoutComments(full)
    shorter += full.length - short.length
    expect(same(full, short), file).toBe(true)
  }
  expect(shorter).toBeGreaterThan(10_000)
  expect(same('a = 1', 'a = 2')).toBe(false)
})
