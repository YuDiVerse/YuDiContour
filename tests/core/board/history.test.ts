import { describe, expect, it } from 'vitest'
import { copyFrame, type Command } from '../../../src/core/board/commands'
import { newBoard, newFrame } from '../../../src/core/board/create'
import { checkBoard } from '../../../src/core/board/file'
import { execute, lookAtBoard, lookIntoFrame, redo, startHistory, undo, type History } from '../../../src/core/board/history'
import type { Board, Mode } from '../../../src/core/board/schema'
import { between, randomVec, seededRandom } from '../math/helpers'
import type { Vec3 } from '../../../src/core/math/vec'
import { boardOf, frame, freeze } from './helpers'

function run(history: History, command: Command, time = 0): History {
  const result = execute(history, command, time)
  if (!result.ok) throw new Error(result.message)
  return result.history
}

const undoAll = (history: History) => {
  while (history.past.length > 0) history = undo(history)
  return history
}

const redoAll = (history: History) => {
  while (history.future.length > 0) history = redo(history)
  return history
}

/** A command that may be right or wrong, as a user, a file or an assistant could send it. */
function randomCommand(random: () => number, board: Board, newId: () => string): Command {
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]
  const id = random() < 0.05 || board.frames.length === 0 ? 'nobody' : pick(board.frames).id
  const vector = (): Vec3 => randomVec<Vec3>(random, 3, random() < 0.05 ? 1e13 : 20)
  const makeCommand = pick<() => Command>([
    () => ({
      type: 'addFrames',
      frames: [newFrame({
        id: newId(), parentId: random() < 0.5 ? null : id, mode: pick<Mode>(['2d', '3d']), origin: vector(),
        bounds: { x: between(random, -20, 20), y: 0, width: between(random, -1, 10), height: 5 },
      })],
    }),
    () => ({ type: 'addFrames', frames: board.frames.length > 0 ? copyFrame(board, id, newId) : [] }),
    () => ({ type: 'changeFrame', id, changes: { origin: vector(), gridStep: between(random, 0, 21) } }),
    () => ({ type: 'changeFrame', id, changes: { basis: [vector(), vector(), vector()] } }),
    () => ({ type: 'moveFrame', id, by: vector() }),
    () => ({ type: 'deleteFrames', ids: [id] }),
    () => ({ type: 'setCode', id, code: pick(['', 'draw([1, 2])', 'x'.repeat(60_000), '# é 😀']) }),
    () => ({ type: 'setParameters', id, parameters: [{ name: pick(['k', 'n', 'not a name']), value: between(random, -5, 5), min: -100, max: 100, step: 0.1 }] }),
    () => ({ type: 'setMode', id, mode: pick<Mode>(['2d', '3d']) }),
    () => ({ type: 'changeSettings', changes: { name: pick(['A', 'B', '']), gridStep: 2 } }),
  ])
  return makeCommand()
}

describe('undo', () => {
  it.each(Array.from({ length: 40 }, (_, seed) => seed))('gets the starting board back after random commands (seed %i)', seed => {
    const random = seededRandom(seed)
    let count = 0
    const start = freeze(boardOf(frame('a'), frame('b', 'a'), frame('c', 'b', { mode: '3d' })))
    let history = startHistory(start)
    let time = 0
    let refused = 0
    for (let step = 0; step < 100; step++) {
      time += random() * 2000
      const result = execute(history, randomCommand(random, history.board, () => `n${count++}`), time)
      if (!result.ok) {
        expect(result.message).not.toBe('')
        refused++
        continue
      }
      history = freeze(result.history)
      if (random() < 0.1) history = undo(history)
      // Whatever the commands were, the result can be saved and read again
      expect(checkBoard(history.board)).toEqual({ ok: true, board: history.board })
    }
    expect(refused).toBeGreaterThan(0)
    const steps = history.past.length
    expect(steps).toBeGreaterThan(1)
    const back = undoAll(history)
    expect(back.board).toEqual(start)
    let forward = back
    for (let step = 0; step < steps; step++) forward = redo(forward)
    expect(forward.board).toEqual(history.board)
  })

  it('goes forward to the last board again', () => {
    let history = startHistory(boardOf(frame('a')))
    for (let step = 0; step < 5; step++) history = run(history, { type: 'moveFrame', id: 'a', by: [1, 0, 0] }, step * 5000)
    const end = history.board
    expect(redoAll(undoAll(history)).board).toEqual(end)
  })

  it('keeps the last 200 steps', () => {
    let history = startHistory(newBoard('board'))
    for (let step = 0; step < 250; step++) history = run(history, { type: 'changeSettings', changes: { name: `n${step}` } }, step * 5000)
    expect(history.past).toHaveLength(200)
    expect(undoAll(history).board.settings.name).toBe('n49')
  })

  it('forgets the way forward after a new change', () => {
    let history = run(startHistory(boardOf(frame('a'))), { type: 'moveFrame', id: 'a', by: [1, 0, 0] })
    history = run(undo(history), { type: 'setCode', id: 'a', code: 'x' })
    expect(history.future).toEqual([])
  })
})

describe('joining rapid changes', () => {
  const start = () => startHistory(boardOf(frame('a'), frame('b')))
  const slide = (history: History, id: string, value: number, time: number, name = 'k') =>
    run(history, { type: 'setParameters', id, parameters: [{ name, value, min: -100, max: 100, step: 0.1 }] }, time)

  it('makes one step of a slider that moves', () => {
    let history = start()
    for (let step = 0; step < 100; step++) history = slide(history, 'a', step, step * 50)
    expect(history.past).toHaveLength(1)
    expect(history.board.frames[0].parameters).toEqual([{ name: 'k', value: 99, min: -100, max: 100, step: 0.1 }])
  })

  it('starts a new step after a pause, for another frame, for another name and after undo', () => {
    let history = slide(slide(start(), 'a', 1, 0), 'a', 2, 1500)
    expect(history.past).toHaveLength(2)
    history = slide(history, 'b', 1, 1600)
    expect(history.past).toHaveLength(3)
    history = slide(history, 'b', 1, 1700, 'm')
    expect(history.past).toHaveLength(4)
    history = slide(undo(history), 'b', 5, 1750)
    expect(history.past).toHaveLength(4)
  })

  it('makes one step of a gesture, however slow it is and whatever happens beside it', () => {
    const play = (history: History, id: string, value: number, time: number, gesture: string) => {
      const result = execute(history, { type: 'setParameters', id, parameters: [{ name: 'k', value, min: -100, max: 100, step: 1 }] }, time, gesture)
      if (!result.ok) throw new Error(result.message)
      return result.history
    }
    const before = start()
    let history = before
    for (let step = 1; step <= 50; step++) {
      history = play(history, 'a', step, step * 3000, 'first')
      history = play(history, 'b', -step, step * 3000, 'second')
      // The user writes code meanwhile, and that is one step too
      history = run(history, { type: 'setCode', id: 'b', code: 'x'.repeat(step) }, step * 300)
    }
    expect(history.past).toHaveLength(3)
    expect(undoAll(history).board).toEqual(before.board)
    // The slider moves again after undo, or by hand, or in another play
    expect(play(undo(history), 'a', 7, 0, 'first').past).toHaveLength(3)
    expect(slide(history, 'a', 7, 150_001).past).toHaveLength(4)
    expect(play(history, 'a', 7, 150_001, 'third').past).toHaveLength(4)
  })

  it('never joins adding frames', () => {
    const history = run(run(start(), { type: 'addFrames', frames: [frame('x')] }), { type: 'addFrames', frames: [frame('y')] })
    expect(history.past).toHaveLength(2)
  })
})

describe('looking around', () => {
  const zoom = (history: History, id: string, value: number) =>
    lookIntoFrame(lookAtBoard(history, { x: 1, y: 2, zoom: 80 }), id, { view: { x: 0, y: 0, zoom: value } })

  it('is no step, and undo and redo keep the current views', () => {
    let history = run(startHistory(boardOf(frame('a'))), { type: 'setCode', id: 'a', code: 'x' })
    history = zoom(history, 'a', 3)
    expect(history.past).toHaveLength(1)
    history = undo(history)
    expect(history.board.view.zoom).toBe(80)
    expect(history.board.frames[0].view.zoom).toBe(3)
    history = redo(zoom(history, 'a', 4))
    expect(history.board.frames[0]).toMatchObject({ code: 'x', view: { zoom: 4 } })
  })

  it('never makes a board that cannot be saved', () => {
    const start = startHistory(boardOf(frame('a')))
    const { position, target } = start.board.frames[0].camera
    const bad = [NaN, Infinity, -Infinity]
    for (const value of bad) {
      expect(lookAtBoard(start, { x: value, y: 0, zoom: 50 }).board).toBe(start.board)
      expect(lookIntoFrame(start, 'a', { view: { x: 0, y: 0, zoom: value } }).board).toBe(start.board)
      expect(lookIntoFrame(start, 'a', { camera: { position: [value, 0, 0], target } }).board).toBe(start.board)
    }
    expect(lookIntoFrame(start, 'a', { camera: { position, target: position } }).board).toBe(start.board)
    expect(lookAtBoard(start, { x: 1e300, y: -1e300, zoom: 0 }).board.view).toEqual({ x: 1e12, y: -1e12, zoom: 1e-6 })
    expect(lookIntoFrame(start, 'a', { view: { x: 0, y: 0, zoom: 1e7 } }).board.frames[0].view.zoom).toBe(1e6)
  })

  it('brings a deleted frame back with the view that it had', () => {
    const history = run(zoom(startHistory(boardOf(frame('a'))), 'a', 3), { type: 'deleteFrames', ids: ['a'] })
    expect(undo(history).board.frames[0].view.zoom).toBe(3)
  })
})
