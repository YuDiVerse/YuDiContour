import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newBoard } from '../../src/core/board/create'
import { applyCommand } from '../../src/core/board/commands'
import type { TableAbout } from '../../src/core/board/schema'
import { addCommands, addFramesOf, dispatch, runByUser, undoChange } from '../../src/store/actions'
import { stopRun } from '../../src/store/runner'
import { useApp } from '../../src/store/state'
import { textOf } from '../../src/store/tables'
import { done, failed, python, setStatus } from './fakePython'
import { frameOf, startWith } from './helpers'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)
vi.mock('../../src/store/tables', () => ({ textOf: vi.fn() }))

/** How the data of a board gets to the code of its frames. */

const { getState } = useApp
const about = (name: string, digit: string): TableAbout => ({ name, hash: digit.repeat(64), columns: [{ name: 'a', kind: 'number' }], rows: 1, bytes: 30 })
const mine = about('mine', '1')
const status = () => getState().runs.a
const isDone = () => vi.waitFor(() => expect(status()?.status).toBe('done'))
const given = () => python.runPython.mock.lastCall?.[0].data

beforeEach(() => {
  for (const one of [python.runPython, python.giveTable, python.hasTable, vi.mocked(textOf)]) one.mockReset()
  python.runPython.mockImplementation(async () => done())
  const there = new Set<string>()
  python.hasTable.mockImplementation(hash => there.has(hash))
  python.giveTable.mockImplementation(({ hash }) => { there.add(hash) })
  vi.mocked(textOf).mockResolvedValue({ text: '"a"\n1\n' })
  setStatus({ state: 'ready' })
  startWith(frameOf('a', { code: 'points(dataset("mine"))' }))
  dispatch({ type: 'putData', table: mine })
})

describe('code that uses data', () => {
  it('gets it before it runs, and the next run does not wait for it again', async () => {
    runByUser('a')
    await isDone()
    expect(python.giveTable).toHaveBeenCalledExactlyOnceWith({ hash: mine.hash, columns: mine.columns, text: '"a"\n1\n' })
    expect(given()).toEqual([{ name: 'mine', hash: mine.hash }])
    runByUser('a')
    await vi.waitFor(() => expect(python.runPython).toHaveBeenCalledTimes(2))
    expect([vi.mocked(textOf).mock.calls.length, python.giveTable.mock.calls.length]).toEqual([1, 1])
  })

  it('hears why a table is missing, and runs, because it may only need another one', async () => {
    vi.mocked(textOf).mockResolvedValue({ why: 'There is no connection.' })
    runByUser('a')
    await isDone()
    expect(python.giveTable).not.toHaveBeenCalled()
    expect(given()).toEqual([{ name: 'mine', hash: mine.hash, why: 'There is no connection.' }])
  })

  it('can be stopped while the data loads', async () => {
    vi.mocked(textOf).mockReturnValue(new Promise(() => {}))
    runByUser('a')
    await vi.waitFor(() => expect(status()).toMatchObject({ status: 'working', text: 'Loading the data “mine”' }))
    stopRun('a')
    await vi.waitFor(() => expect(status()).toEqual({ status: 'stopped', message: 'Stopped' }))
    expect(python.runPython).not.toHaveBeenCalled()
  })

  it('runs again after an error when the user adds the data that was missing', async () => {
    startWith(frameOf('a', { code: 'points(dataset("mine"))' }))
    python.runPython.mockImplementationOnce(async () => failed('There is no data with the name "mine"'))
    runByUser('a')
    await vi.waitFor(() => expect(status()?.status).toBe('failed'))
    addCommands([{ type: 'putData', table: mine }])
    await isDone()
    expect(given()).toEqual([{ name: 'mine', hash: mine.hash }])
  })

  it('runs again when its data changes, also with undo, and other code does not', async () => {
    runByUser('a')
    await isDone()
    const next = about('mine', '2')
    dispatch({ type: 'putData', table: next })
    await vi.waitFor(() => expect(given()).toEqual([{ name: 'mine', hash: next.hash }]))
    undoChange()
    await vi.waitFor(() => expect(given()).toEqual([{ name: 'mine', hash: mine.hash }]))

    startWith(frameOf('a'))
    runByUser('a')
    await isDone()
    python.runPython.mockClear()
    dispatch({ type: 'putData', table: mine })
    await new Promise(resolve => setTimeout(resolve, 30))
    expect(python.runPython).not.toHaveBeenCalled()
    expect(textOf).toHaveBeenCalledTimes(2)
  })
})

describe('the data of a board', () => {
  it('has each name once, so the same name replaces a table', () => {
    const board = getState().history.board
    const put = applyCommand(board, { type: 'putData', table: about('mine', '3') })
    expect(put.ok && put.board.data).toEqual([about('mine', '3')])
    const gone = applyCommand(board, { type: 'removeData', name: 'mine' })
    expect(gone.ok && 'data' in gone.board).toBe(false)
    expect(applyCommand(board, { type: 'putData', table: mine })).toEqual({ ok: true, board })
    expect(applyCommand(board, { type: 'removeData', name: 'other' })).toEqual({ ok: true, board })
  })

  it('refuses a name with signs that nobody sees, a wrong hash, and too many tables', () => {
    const board = getState().history.board
    for (const table of [{ ...mine, name: 'a\u202Eb' }, { ...mine, name: ' ' }, { ...mine, hash: '../../users' }, { ...mine, columns: [] }]) {
      expect(applyCommand(board, { type: 'putData', table })).toMatchObject({ ok: false, message: expect.stringContaining('This data is not possible') })
    }
    const full = { ...board, data: Array.from({ length: 10 }, (_, index) => about(`t${index}`, `${index}`)) }
    expect(applyCommand(full, { type: 'putData', table: mine })).toEqual({ ok: false, message: 'A board can have up to 10 tables of data.' })
  })

  it('comes with the frames of another board, unless the same name is something else here', () => {
    const frames = [frameOf('b', { code: 'points(dataset("mine"))' })]
    addFramesOf({ ...newBoard('other'), frames, data: [about('mine', '4')] })
    expect(getState().history.board.frames).toHaveLength(1)
    expect(getState().notices.map(({ text }) => text)).toEqual([expect.stringContaining('other data with the name “mine”')])
    addFramesOf({ ...newBoard('other'), frames, data: [mine] })
    expect(getState().history.board.frames).toHaveLength(2)
    // Data that no frame uses does not come along
    addFramesOf({ ...newBoard('other'), frames: [frameOf('c')], data: [about('secret', '5')] })
    expect(getState().history.board.data).toEqual([mine])
  })
})
