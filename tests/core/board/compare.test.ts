import { describe, expect, it } from 'vitest'
import { compareBoards } from '../../../src/core/board/compare'
import { boardOf, frame } from './helpers'

const named = (id: string, changes = {}) => frame(id, null, { name: id.toUpperCase(), ...changes })

describe('two versions of a board', () => {
  it('names what is only in one of them and what is different', () => {
    const mine = boardOf(named('a'), named('b', { code: 'plot(1)' }), named('mine'))
    const theirs = boardOf(named('theirs'), named('b', { code: 'plot(2)' }), named('a'))
    expect(compareBoards(mine, theirs)).toEqual({ onlyMine: ['MINE'], onlyTheirs: ['THEIRS'], changed: ['B'], hasOtherName: false, hasOtherGrid: false, hasOtherData: false })
  })

  it('does not count where somebody looks, nor the order of the keys', () => {
    const one = named('a')
    const same = Object.fromEntries(Object.entries({ ...one, view: { x: 9, y: 9, zoom: 3 } }).reverse()) as typeof one
    expect(compareBoards(boardOf(one), { ...boardOf(same), view: { x: 5, y: 5, zoom: 80 } })).toEqual({ onlyMine: [], onlyTheirs: [], changed: [], hasOtherName: false, hasOtherGrid: false, hasOtherData: false })
  })

  it('sees another name, a part that is missing and a shorter list', () => {
    const board = boardOf(named('a', { parameters: [{ name: 'k', value: 1 }] }))
    const other = { ...boardOf(named('a', { parameters: [] })), settings: { ...board.settings, name: 'Other' } }
    expect(compareBoards(board, other)).toMatchObject({ changed: ['A'], hasOtherName: true, hasOtherGrid: false, hasOtherData: false })
    expect(compareBoards(other, board)).toMatchObject({ changed: ['A'], hasOtherName: true, hasOtherGrid: false, hasOtherData: false })
    expect(compareBoards(board, { ...board, settings: { ...board.settings, gridStep: 7 } })).toMatchObject({ changed: [], hasOtherName: false, hasOtherGrid: true })
  })
})
