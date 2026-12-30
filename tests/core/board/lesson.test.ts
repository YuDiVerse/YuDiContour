import { describe, expect, it } from 'vitest'
import { applyCommand } from '../../../src/core/board/commands'
import { renamedCodes } from '../../../src/core/code/rename'
import { readBoard, writeBoard } from '../../../src/core/board/file'
import { atStep, betweenSteps, freeSliders } from '../../../src/core/board/lesson'
import type { Board, LessonStep } from '../../../src/core/board/schema'
import { boardOf, frame, freeze } from './helpers'

const slider = (name: string, value: number, min = 0, max = 10, step = 0.5) => ({ name, value, min, max, step })
const step = (parts: Partial<LessonStep> = {}): LessonStep => ({ title: 'A step', text: 'Some text', ...parts })

const lesson = (...steps: LessonStep[]): Board => freeze({
  ...boardOf(
    frame('flat', null, { parameters: [slider('step', 1, 1, 3, 1), slider('a', 2), slider('b', 5)] }),
    frame('space', null, { mode: '3d', parameters: [slider('step', 1, 1, 3, 1), slider('a', 2), slider('c', 1)] }),
  ),
  lesson: { at: 0, steps },
})
const values = ({ frames }: Board) => frames.map(({ parameters }) => parameters.map(({ value }) => value))
const names = (board: Board, shown = board.frames) => shown.map(one => freeSliders(board.lesson, shown, one).map(({ name }) => name))

describe('a step of a lesson', () => {
  it('moves the sliders in every frame, and leaves the others', () => {
    const board = atStep(lesson(step(), step({ sliders: { a: 7 } })), 1)
    expect(board.lesson!.at).toBe(1)
    expect(values(board)).toEqual([[2, 7, 5], [2, 7, 1]])
  })

  it('stays inside the range of a slider, and does not make new ones', () => {
    expect(values(atStep(lesson(step(), step({ sliders: { a: 99, nothing: 3, b: -4 } })), 1))).toEqual([[2, 10, 0], [2, 10, 1]])
  })

  it('has a view for flat frames and a camera for the others', () => {
    const view = { x: 1, y: 2, zoom: 3 }
    const camera = { position: [1, 2, 3] as [number, number, number], target: [0, 0, 1] as [number, number, number] }
    const from = lesson(step(), step({ view, camera }))
    const [flat, space] = atStep(from, 1).frames
    expect([flat.view, flat.camera]).toEqual([view, from.frames[0].camera])
    expect([space.view, space.camera]).toEqual([from.frames[1].view, camera])
  })

  it('that does not exist changes nothing', () => {
    const board = lesson(step())
    expect(atStep(board, 1)).toBe(board)
    expect(atStep(board, -1)).toBe(board)
    const plain = boardOf(frame('a'))
    expect(atStep(plain, 0)).toBe(plain)
  })
})

describe('the way to the next step', () => {
  const from = lesson(step(), step({ sliders: { a: 7, b: 6 }, view: { x: 4, y: 0, zoom: 4 } }))
  const to = atStep(from, 1)

  it('starts at the old values with the new text, and ends at the step', () => {
    expect(values(betweenSteps(from, to, 0))).toEqual([[2, 2, 5], [2, 2, 1]])
    expect(betweenSteps(from, to, 0).lesson!.at).toBe(1)
    expect(values(betweenSteps(from, to, 1))).toEqual(values(to))
  })

  it('only stops at values that the slider can have, and zooms evenly', () => {
    const half = betweenSteps(from, to, 0.5)
    expect(values(half)[0]).toEqual([2, 4.5, 5.5])
    expect(half.frames[0].view.x).toBe(2)
    expect(half.frames[0].view.zoom).toBeCloseTo(2, 12)
  })
})

describe('the sliders beside a lesson', () => {
  it('are there once for all frames, without the number of the step', () => {
    expect(names(lesson(step()))).toEqual([['a', 'b'], ['c']])
  })
  it('are complete for a frame that is alone on the screen', () => {
    const board = lesson(step())
    expect(names(board, [board.frames[1]])).toEqual([['a', 'c']])
  })
  it('leave out what the step hides', () => {
    expect(names(lesson(step({ hidden: ['a'] })))).toEqual([['b'], ['c']])
  })
  it('are all there on a board without a lesson', () => {
    expect(names(boardOf(...lesson(step()).frames))).toEqual([['step', 'a', 'b'], ['step', 'a', 'c']])
  })
})

describe('a lesson in a file', () => {
  it('comes back as it was', () => {
    const board = lesson(step({ sliders: { a: 1 }, hidden: ['b'], view: { x: 0, y: 0, zoom: 1 } }), step())
    expect(readBoard(writeBoard(board))).toEqual({ ok: true, board })
  })

  const broken = (part: object) => {
    const board = lesson(step())
    const result = readBoard(JSON.stringify({ ...board, lesson: { ...board.lesson, ...part } }))
    return result.ok ? '' : result.problems[0]
  }
  it.each<[string, object]>([
    ['no step', { steps: [] }],
    ['a present step that is not there', { at: 1 }],
    ['half a step', { at: 0.5 }],
    ['too many steps', { steps: Array.from({ length: 31 }, () => step()) }],
    ['a text that is too long', { steps: [step({ text: 'x'.repeat(2001) })] }],
    ['a value that is no number', { steps: [{ ...step(), sliders: { a: '1' } }] }],
    ['a view that is not possible', { steps: [step({ view: { x: 0, y: 0, zoom: 0 } })] }],
    ['parts that a step does not have', { steps: [{ ...step(), html: '<b>x</b>' }] }],
  ])('is refused with %s', (_, part) => expect(broken(part)).toMatch(/^lesson/))
})

describe('a new name for a slider', () => {
  const base = lesson(step({ hidden: ['a', 'b'] }), step({ sliders: { a: 7, b: 1 } }))
  const board = { ...base, frames: base.frames.map(one => ({ ...one, code: "plot('a*x', -a, 1)" })) }
  const rename = (from: Board, to: string) => applyCommand(freeze(from), { type: 'renameSlider', id: 'flat', name: 'a', to, codes: renamedCodes(from.frames, 'a', to) })

  it('is new in every frame and in the steps, so the lesson goes on', () => {
    const result = rename(board, 'p')
    if (!result.ok) throw new Error(result.message)
    expect(result.board.frames.map(({ code }) => code)).toEqual(["plot('p*x', -p, 1)", "plot('p*x', -p, 1)"])
    expect(result.board.lesson!.steps.map(({ sliders, hidden }) => ({ sliders, hidden }))).toEqual([{ hidden: ['p', 'b'] }, { sliders: { p: 7, b: 1 } }])
    expect(values(atStep(result.board, 1))).toEqual([[2, 7, 1], [2, 7, 1]])
  })

  it('cannot be the one of another slider, or of the step', () => {
    expect(rename(board, 'c')).toEqual({ ok: false, message: 'There is a slider c already.' })
    expect(rename(board, 'step')).toMatchObject({ ok: false })
  })

  it('stays in its frame on a board without a lesson', () => {
    const result = rename({ ...board, lesson: undefined }, 'c')
    expect(result.ok && names(result.board)).toEqual([['step', 'c', 'b'], ['step', 'a', 'c']])
  })
})
