import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { axesOf, slidersOf } from '../../src/core/board/inputs'
import { atStep, freeSliders, STEP_SLIDER } from '../../src/core/board/lesson'
import { boardSchema, type Frame } from '../../src/core/board/schema'
import { lessonBoard } from '../../src/examples/lessonBoards'
import { LESSONS } from '../../src/examples/lessons'
import { startPython, VIEW_2D, VIEW_3D } from './python'

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

function run(frame: Frame, sliders: Record<string, number>, code = frame.code) {
  const { error, warnings, scene, output } = session.run({
    id: 1, frame: frame.id, code, sliders, axes: axesOf(frame), view: frame.mode === '2d' ? VIEW_2D : VIEW_3D, draft: false,
  })
  expect(error, JSON.stringify(sliders)).toBeNull()
  // The last lesson asks for an equation that no point solves
  expect(warnings.filter(one => !one.endsWith('because no point solves the equation')), JSON.stringify(sliders)).toEqual([])
  return { scene, output: output.trim() }
}

describe('every lesson', () => {
  it('has a list with four lessons in each field', () => {
    expect(LESSONS).toHaveLength(12)
    for (const field of new Set(LESSONS.map(one => one.field))) expect(LESSONS.filter(one => one.field === field)).toHaveLength(4)
  })

  it.each(LESSONS.map(({ name }) => name))('%s draws in every step without a warning, at both ends of the sliders too', name => {
    const board = lessonBoard(name)!
    expect(boardSchema.safeParse(board).success).toBe(true)
    const { steps } = board.lesson!
    expect(steps[0].title).toBe(LESSONS.find(one => one.name === name)!.title)
    expect(steps[0].title).toMatch(/\?$/)
    expect(steps.at(-1)!.title).toBe('Your turn')
    for (const [index, { sliders = {}, hidden = [] }] of steps.entries()) {
      const { frames, lesson } = atStep(board, index)
      // What the user changed in another step does not stay, except where nobody sees it
      const names = new Set(frames.flatMap(frame => freeSliders(lesson, frames, frame).map(one => one.name)))
      for (const one of names) expect(sliders, `step ${index + 1}`).toHaveProperty(one)
      for (const one of hidden) expect(names).not.toContain(one)
      for (const [slider, value] of Object.entries(sliders)) {
        const owners = frames.flatMap(({ parameters }) => parameters.filter(one => one.name === slider))
        expect(owners.length, slider).toBeGreaterThan(0)
        for (const one of owners) {
          // The step's text speaks about this value, so the slider must be able to have it
          expect(one.value).toBe(value)
          expect((value - one.min) / one.step).toBeCloseTo(Math.round((value - one.min) / one.step), 6)
        }
      }
      for (const frame of frames) {
        const values = slidersOf(frame)
        expect(run(frame, values).scene.length).toBeGreaterThan(0)
        for (const { name: one, min, max } of frame.parameters) if (one !== STEP_SLIDER) for (const value of [min, max]) run(frame, { ...values, [one]: value })
      }
    }
  }, 60_000)
})

/** What the texts say, calculated by the code of the lesson. The steps count from 1, as on the screen. */
const STATEMENTS: readonly [lesson: string, step: number, frame: number, code: string, wanted: number[]][] = [
  ['determinant', 2, 0, '[fill_determinant(M)]', [3]],
  ['determinant', 3, 0, '[fill_determinant(M)]', [1]],
  ['determinant', 4, 0, '[fill_determinant(M)]', [0]],
  ['determinant', 5, 0, 'M @ [-2, 1]', [0, 0]],
  ['determinant', 6, 0, '[fill_determinant(M)]', [-2]],
  ['eigenvectors', 2, 0, 'M @ [2, 1]', [4, 2]],
  ['eigenvectors', 3, 0, 'M @ [-1, 1]', [-0.5, 0.5]],
  ['eigenvectors', 6, 0, 'M @ [1, 0]', [0, 1]],
  ['basis', 3, 0, 'new', [3, 1]],
  ['basis', 5, 0, 'new', [1, 2]],
  ['squares', 2, 0, '[total]', [1.5]],
  ['squares', 5, 1, 'shadow', [0.5, 2, 3.5]],
  ['squares', 5, 1, '[np.sum((y - shadow)**2)]', [1.5]],
  ['squares', 6, 1, 'y - shadow', [-0.5, 1, -0.5]],
  ['squares', 6, 1, '[(y - (0.7*np.array(ones) + 0.2*np.array(places))) @ ones, (y - (0.7*np.array(ones) + 0.2*np.array(places))) @ places]', [6 - 3 * 0.7, 3 - 2 * 0.2]],
  ['squares', 7, 0, '[m, h, total]', [1.5, 2, 1.5]],
  ['derivative', 2, 0, '[slope]', [1.5]],
  ['derivative', 3, 0, '[slope]', [1.125]],
  ['derivative', 4, 0, '[slope]', [1.0025]],
  ['derivative', 5, 0, '[slope]', [1]],
  ['derivative', 6, 0, '[slope]', [-1]],
  ['gradient', 4, 0, 'up', [-0.5, 1]],
  ['gradient', 6, 0, 'up', [0, 0]],
  ['gradient', 7, 0, '[np.hypot(*up)]', [1]],
  ['cone', 2, 1, '[curve.eccentricity]', [0]],
  ['cone', 7, 1, '[curve.eccentricity]', [Math.SQRT2 * Math.sin(Math.PI / 18)]],
  ['planes', 3, 0, 'point', [1, 1, 1]],
  ['lines', 2, 0, '[size]', [Math.sqrt(34)]],
  ['lines', 3, 0, '[size]', [3]],
  ['lines', 3, 0, 'b', [1, -2.4, 1.8]],
  ['lines', 4, 0, 'n', [0, -4, 3]],
  ['lines', 5, 0, '[size, q @ n]', [3, 15]],
  ['lines', 6, 0, '[size]', [Math.sqrt(10)]],
]

describe('the numbers in the texts', () => {
  it.each(STATEMENTS)('%s, step %i, frame %i: %s', (name, step, frame, code, wanted) => {
    const shown = atStep(lessonBoard(name)!, step - 1).frames[frame]
    const { output } = run(shown, slidersOf(shown), `${shown.code}\nprint([round(float(v), 9) + 0.0 for v in ${code}])`)
    const found = JSON.parse(output) as number[]
    expect(found).toHaveLength(wanted.length)
    found.forEach((value, index) => expect(value).toBeCloseTo(wanted[index], 8))
  })

  const names = (lesson: string, frame: number, variable: string) => lessonBoard(lesson)!.lesson!.steps.map((_, index) => {
    const shown = atStep(lessonBoard(lesson)!, index).frames[frame]
    return run(shown, slidersOf(shown), `${shown.code}\nprint(${variable}.name)`).output
  })
  it('gives the conics their names', () => {
    expect(names('cone', 1, 'curve')).toEqual(['Circle', 'Circle', 'Ellipse', 'Parabola', 'Hyperbola', 'Hyperbola', 'Ellipse'])
  })
  it('gives the quadrics their names', () => {
    expect(names('quadrics', 0, 'surface')).toEqual(['Sphere', 'Ellipsoid', 'Hyperboloid of one sheet', 'Cone', 'Hyperboloid of two sheets', 'Circular cylinder', 'Hyperbolic paraboloid', 'Hyperbolic cylinder'])
  })
  it('has the sums of the rectangles', () => {
    const sum = (n: number, kind: number) => {
      const [frame] = atStep(lessonBoard('rectangles')!, 1).frames
      return Number(run(frame, { ...slidersOf(frame), n, kind }, frame.code.replace(/ {4}plot_riemann\(.*\)/, found => `    print(${found.trim()}.value)`)).output)
    }
    expect(sum(4, 0)).toBeCloseTo(3.5, 9)
    expect(sum(4, 1)).toBeCloseTo(7.5, 9)
    expect(sum(16, 0)).toBeCloseTo(4.84375, 9)
    expect(sum(16, 1)).toBeCloseTo(5.84375, 9)
    expect(sum(4, 2)).toBeCloseTo(5.25, 9)
    expect(sum(4, 3)).toBeCloseTo(5.5, 9)
    // The error of the middles is a quarter with twice as many parts
    expect((sum(4, 2) - 16 / 3) / (sum(8, 2) - 16 / 3)).toBeCloseTo(4, 6)
  })
})

describe('what the last steps ask for', () => {
  /** The last step with other sliders and other code. */
  const attempt = (name: string, sliders: Record<string, number>, change = (code: string) => code) => {
    const [frame] = atStep(lessonBoard(name)!, lessonBoard(name)!.lesson!.steps.length - 1).frames
    return session.run({
      id: 1, frame: frame.id, code: change(frame.code), sliders: { ...slidersOf(frame), ...sliders }, axes: axesOf(frame), view: frame.mode === '2d' ? VIEW_2D : VIEW_3D, draft: false,
    })
  }
  const numbers = (name: string, sliders: Record<string, number>, value: string) => {
    const { error, output } = attempt(name, sliders, code => `${code}\nprint([float(v) for v in ${value}])`)
    expect(error).toBeNull()
    return JSON.parse(output) as number[]
  }

  it('determinant: the plane is flat once on its way', () => {
    const areas = Array.from({ length: 101 }, (_, part) => numbers('determinant', { b: 4, d: 1, t: part / 100 }, '[np.linalg.det(now)]')[0])
    expect(areas[0]).toBeCloseTo(1, 9)
    expect(areas[100]).toBeCloseTo(-2, 9)
    expect(areas.filter((area, index) => index > 0 && Math.sign(area) !== Math.sign(areas[index - 1]))).toHaveLength(1)
  })
  it.each([[0, 1], [180, -1], [360, 1]])('eigenvectors: a turn by %i degrees keeps every line', (turn, value) => {
    numbers('eigenvectors', { turn }, 'M.ravel()').forEach((one, index) => expect(one).toBeCloseTo([value, 0, 0, value][index], 9))
  })
  it('basis: the point is (3, 0), and columns on one line are no basis', () => {
    expect(numbers('basis', { x: 3, y: 0 }, 'np.round(new, 9)')).toEqual([1, -1])
    const { error } = attempt('basis', {}, code => code.replace('[2, -1], [1, 1]', '[2, 4], [1, 2]'))
    expect(error?.message).toMatch(/line|basis/)
  })
  it('squares: only the height of the best line changes', () => {
    for (const middle of [0, 1.5, 4]) {
      const [slope, height] = numbers('squares', { middle }, '[m, h]')
      expect(slope).toBeCloseTo(1.5, 9)
      expect(height).toBeCloseTo((3 + middle) / 3, 9)
    }
  })
  it('derivative: the slope is 2 at 4, and a corner has none', () => {
    expect(numbers('derivative', { a: 4 }, '[slope]')[0]).toBeCloseTo(2, 9)
    const { error, warnings, scene } = attempt('derivative', { a: 0 }, code => code.replace("'x**2/4'", "'abs(x)'").replace('return x**2/4', 'return abs(x)'))
    expect(error).toBeNull()
    expect(warnings.join()).toMatch(/slope|tangent/)
    expect(scene.length).toBeGreaterThan(0)
  })
  it('taylor: the radius is 2 at the root of 3', () => {
    expect(numbers('taylor', { at: 1.73 }, '[radius]')[0]).toBeCloseTo(2, 2)
  })
  it('gradient: its length is 1 on an ellipse', () => {
    expect(numbers('gradient', { x0: 2.4, y0: 0.8 }, '[np.hypot(*up)]')[0]).toBeCloseTo(1, 9)
  })
  it('planes: the point runs away, or it stays', () => {
    expect(numbers('planes', { w: 0.9, d: 2 }, 'point')[0]).toBeCloseTo(-3.5, 6)
    for (const w of [-1, 0, 0.9, 2]) numbers('planes', { w, d: 3 }, 'point').forEach((one, index) => expect(one).toBeCloseTo([1.5, 1.5, 0][index], 6))
  })
  it('lines: they meet at −5', () => {
    expect(numbers('lines', { up: -5 }, '[size]')[0]).toBeCloseTo(0, 9)
  })
  it.each([[{ d: 0 }, /planes/], [{ b: 1, c: 1, d: 0 }, /[Pp]oint/], [{ b: 1, c: 1, d: -1 }, /[Nn]o/]])('quadrics: %o', (sliders, name) => {
    const { error, output } = attempt('quadrics', sliders, code => `${code}\nprint(surface.name)`)
    expect(error).toBeNull()
    expect(output).toMatch(name)
  })
})
