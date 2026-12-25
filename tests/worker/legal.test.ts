import { describe, expect, it } from 'vitest'
import { textOf, type Package } from '../../scripts/licences'
import { missingLegal } from '../../src/features/help/contact'

const one = (about: Partial<Package>): Package => ({ name: 'one', version: '1.0.0', licence: 'MIT', text: 'Copyright (c) Ada', ...about })

describe('the list of licences', () => {
  it('has the text of each package, in the order of their names', () => {
    const text = textOf([one({ name: 'two' }), one({})])
    expect(text.indexOf('one 1.0.0 (MIT)\n\nCopyright (c) Ada')).toBeGreaterThan(0)
    expect(text.indexOf('two 1.0.0')).toBeGreaterThan(text.indexOf('one 1.0.0'))
  })

  it('brings the text when a package only names its licence, and stops the build when nobody knows the text', () => {
    expect(textOf([one({ text: '' })])).toContain('Permission is hereby granted, free of charge')
    const apache = one({ name: 'api', licence: 'Apache-2.0', text: 'TERMS AND CONDITIONS FOR USE, REPRODUCTION' })
    expect(textOf([apache, one({ name: 'app', licence: 'Apache-2.0', text: '' })])).toContain('The text of this licence is under api.')
    expect(() => textOf([one({ licence: 'Apache-2.0', text: '' })])).toThrow('one has no text of its licence')
  })
})

it('names everything that has to be decided before visitors come', () => {
  expect(missingLegal({ contact: null, operator: null, validFrom: null })).toHaveLength(3)
  expect(missingLegal({ contact: 'help@example.org', operator: 'Ada, 1 Example Street', validFrom: '1 March 2027' })).toEqual([])
})
