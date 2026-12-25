import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { onlyDocs, readReference } from '../../../src/core/code/reference'

const FOLDER = 'sandbox/python/yudimath'

it.each(readdirSync(FOLDER).filter(name => name.endsWith('.py')))('says the same about %s from the part that the app gets', name => {
  const source = readFileSync(`${FOLDER}/${name}`, 'utf8')
  expect(readReference(onlyDocs(source))).toEqual(readReference(source))
  expect(onlyDocs(source)).not.toMatch(/^ {4}(return|raise|drawing\.)/m)
})
