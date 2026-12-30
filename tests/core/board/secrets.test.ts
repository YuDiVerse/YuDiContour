import { describe, expect, it } from 'vitest'
import { MANY_NUMBERS, warningsOf } from '../../../src/core/board/secrets'
import { boardOf, frame } from './helpers'

const inCode = (code: string) => warningsOf(boardOf(frame('one', null, { name: 'Data', code })))
/** Not real. In two parts, so that no scanner takes this file for a leak. */
const key = (start: string, length: number) => start + 'a1B2'.repeat(length).slice(0, length)

describe('what should not become public', () => {
  it.each([
    key('sk-', 48), key('sk-ant-api03-', 90), key('sk-or-v1-', 64), key('AIza', 35), key('ghp_', 36), key('github_pat_', 60), key('gsk_', 52), key('xai-', 80),
    key('hf_', 34), key('xoxb-', 40), 'AKIA' + 'ABCD1234EFGH5678', '-----BEGIN ' + 'PRIVATE KEY-----', `${key('eyJ', 20)}.${key('eyJ', 40)}.${key('', 40)}`,
  ])('finds %s', text => {
    expect(inCode(`x = 1\nkey = "${text}"`)).toEqual(['“Data”, line 2, has text that looks like a key or a password.'])
  })

  it('finds a long value whose name says what it is', () => {
    for (const line of ['api_key = "f81d4fae7dec11d0a765"', "PASSWORD: 'correct4horse9battery'", '{"access_token": "0f8fad5bd9cb469fa165"}']) expect(inCode(line)).toHaveLength(1)
  })

  it('looks into the formulas of a mapping', () => {
    const coordinates = { type: 'own' as const, x: 'u', y: `v + ${key('sk-', 48)}`, u: [0, 1] as [number, number], v: [0, 1] as [number, number] }
    expect(warningsOf(boardOf(frame('one', null, { name: 'Data', coordinates })))).toEqual(['The mapping of “Data” has text that looks like a key or a password.'])
  })

  it('says in which line a private key begins', () => {
    expect(inCode('x = 1\n\n-----BEGIN ' + 'PRIVATE KEY-----\nMIIEabc')).toEqual(['“Data”, line 3, has text that looks like a key or a password.'])
  })

  it('does not disturb with ordinary maths', () => {
    for (const code of [
      'plot(lambda x: sin(x) / x)', 'token = words[3]', 'secret = "x"', 'risk = 1 - task_probability_of_the_other_one', 'api_key = ""', '# the password is not here', 'sk = [1, 2, 3]',
    ]) expect(inCode(code)).toEqual([])
  })

  it('looks at names and at the text of a lesson too', () => {
    const board = { ...boardOf(frame('one')), settings: { name: key('ghp_', 36), gridStep: 1 }, lesson: { at: 0, steps: [{ title: 'Start', text: key('sk-', 40) }] } }
    expect(warningsOf(board)).toHaveLength(2)
  })

  it('says it when a frame has a table of data', () => {
    const table = (count: number) => `data = [${Array.from({ length: count }, (_, index) => index * 1.5).join(', ')}]`
    expect(inCode(table(MANY_NUMBERS - 1))).toEqual([])
    expect(inCode(table(1200))).toEqual(['“Data” has 1,200 numbers in its code. Everybody who opens the board can copy them.'])
  })
})
