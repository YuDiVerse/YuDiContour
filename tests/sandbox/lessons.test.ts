import { createHash } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import type { Session } from '../../sandbox/session'
import { axesOf, slidersOf } from '../../src/core/board/inputs'
import { layoutOf, placedFrame } from '../../src/core/board/layout'
import { atStep, freeSliders, STEP_SLIDER } from '../../src/core/board/lesson'
import { readBoard, writeBoard } from '../../src/core/board/file'
import { boardSchema, type Frame } from '../../src/core/board/schema'
import { pictureAt } from '../../src/core/board/film'
import { exampleBoard } from '../../src/examples/examples'
import { lessonBoard } from '../../src/examples/lessonBoards'
import { LESSONS } from '../../src/examples/lessons'
import type { Scene, SceneObjectOf } from '../../src/core/board/scene'
import type { SeenIn } from '../../src/runtime/protocol'
import { startPython, VIEW_2D, VIEW_3D } from './python'

/** Where a lesson looks at a flat or a deep frame, for the steps that move the view or the camera. */
const CENTER = [0, 0, 0]

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

/** A flat frame as it is seen in the middle of the window. */
function viewOf(frame: Frame): SeenIn {
  if (frame.mode === '3d') return VIEW_3D
  const [x, y] = frame.origin
  const { toScreen, box } = placedFrame(layoutOf([frame], { x, y, zoom: 60 }, { width: 1280, height: 760 }), frame.id)!
  return { mode: '2d', seen: { toScreen, visible: box } }
}

function run(frame: Frame, sliders: Record<string, number>, code = frame.code) {
  const { error, warnings, scene, output, timeline } = session.run({
    id: 1, frame: frame.id, code, sliders, axes: axesOf(frame), view: viewOf(frame), center: CENTER, draft: false, coordinates: frame.coordinates,
  })
  expect(error, JSON.stringify(sliders)).toBeNull()
  // The last lesson asks for an equation that no point solves
  expect(warnings.filter(one => !one.endsWith('because no point solves the equation')), JSON.stringify(sliders)).toEqual([])
  // What stays to be seen at the end
  return { scene: timeline ? pictureAt({ scene, timeline }, timeline.length) : scene, output: output.trim(), timeline }
}

/** The code without its animations: every change is only the picture at its end. */
const STILL = `def change(draw, start, end, **rest):
    draw(end)
    return []
play = lambda *moves, **rest: None
write = fade_in = fade_out = lambda drawn: drawn
`
/** What disappears again is not in the picture at the end. */
const withoutPassing = (code: string) => [...code.matchAll(/fade_out\((\w+)\)/g)].reduce((left, [, name]) => left.replace(new RegExp(`^.*\\b${name}\\b.*$`, 'gm'), ''), code)

/** What a picture has, without the order and without what only the animation needs. Long lists of numbers are only their hash. */
const written = (scene: Scene): string[] => scene.map(one => JSON.stringify(Object.entries(one).filter(([key]) => !['isPlayed', 'firstLine', 'line', ...(one.type === 'curve' ? ['points', 'ends'] : [])].includes(key)).sort(([a], [b]) => a.localeCompare(b)), (_, value: unknown) => {
  if (ArrayBuffer.isView(value)) return createHash('sha256').update(Array.from(value as Float64Array, one => one.toFixed(9)).join()).digest('hex')
  return typeof value === 'number' ? Number(value.toFixed(9)) + 0 : value
})).sort()

/** How far a flat curve is from the nearest curve of another picture. One that changes has more points, so only the place counts. */
function farthest(curve: SceneObjectOf<'curve'>, others: readonly SceneObjectOf<'curve'>[]): number {
  const near = Array.from({ length: curve.points.length / 2 }, (_, index) => curve.points.subarray(2 * index, 2 * index + 2)).filter(([x, y]) => Math.abs(x) < 10 && Math.abs(y) < 5)
  const away = ({ points, ends }: SceneObjectOf<'curve'>) => near.reduce((most, [x, y]) => {
    let least = Infinity
    for (let end = 0, index = 0; index + 1 < points.length / 2; index++) {
      if (index + 1 === ends[end]) { end++; continue }
      const [ax, ay, bx, by] = points.subarray(2 * index, 2 * index + 4)
      const length = (bx - ax) ** 2 + (by - ay) ** 2
      const at = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0
      least = Math.min(least, Math.hypot(ax + at * (bx - ax) - x, ay + at * (by - ay) - y))
    }
    return Math.max(most, least)
  }, 0)
  return Math.min(...others.map(away))
}

const flatCurves = (scene: Scene) => scene.filter((one): one is SceneObjectOf<'curve'> => one.type === 'curve' && one.dimension === 2 && one.points.length > 0)

describe('the animations of the lessons', () => {
  it.each(LESSONS.map(({ name }) => name))('%s ends every step at the picture that its sliders describe', name => {
    const board = lessonBoard(name)!
    let played = 0
    for (let index = 0; index < board.lesson!.steps.length; index++) {
      const { frames } = atStep(board, index)
      for (const frame of frames) {
        const values = slidersOf(frame)
        const { scene, timeline } = run(frame, values)
        if (!timeline) continue
        played++
        expect(timeline.length).toBeLessThanOrEqual(12)
        if (/\.to\(|space\./.test(frame.code)) continue
        const still = run(frame, values, STILL + withoutPassing(frame.code))
        expect(written(scene), `step ${index + 1}, ${frame.name}`).toEqual(written(still.scene))
        for (const curve of flatCurves(still.scene)) expect(farthest(curve, flatCurves(scene)), `step ${index + 1}, ${frame.name}`).toBeLessThan(0.02)
      }
    }
    // The quadrics are about sliders that the user moves
    if (name === 'quadrics') expect(played).toBe(0)
    else expect(played).toBeGreaterThan(0)
  }, 60_000)
})

describe('every lesson', () => {
  it('has a list with at least four lessons in each field', () => {
    expect(LESSONS).toHaveLength(22)
    for (const field of new Set(LESSONS.map(one => one.field))) expect(LESSONS.filter(one => one.field === field).length).toBeGreaterThanOrEqual(4)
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

describe('two people', () => {
  it('see the same samples in the lessons and examples with chance', async () => {
    const other = (await startPython()).session
    const boards = [...['means', 'confidence', 'coin', 'components', 'clusters', 'overfitting'].map(name => lessonBoard(name)!), ...['regression', 'neurons'].map(name => exampleBoard(name)!)]
    for (const board of boards) {
      // The other one gets the board as a file, after another use of Python
      other.run({ id: 1, frame: 'a', code: 'np.random.rand(3)\nnp.random.default_rng().normal(size=5)', sliders: {}, axes: axesOf(board.frames[0]), view: VIEW_2D, draft: false })
      const sent = readBoard(writeBoard(board))
      if (!sent.ok) throw new Error(sent.problems.join())
      const last = (board.lesson?.steps.length ?? 1) - 1
      const [mine, theirs] = [board, sent.board].map((one, index) => (one.lesson ? atStep(one, last) : one).frames.map(frame => {
        const { error, scene } = [session, other][index].run({ id: 1, frame: frame.id, code: frame.code, sliders: slidersOf(frame), axes: axesOf(frame), view: VIEW_2D, center: CENTER, draft: false })
        expect(error).toBeNull()
        return scene
      }))
      expect(theirs, board.settings.name).toEqual(mine)
    }
  }, 90_000)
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
  ['squares', 2, 0, '[picture(m, h)]', [1.5]],
  ['squares', 5, 1, 'shadow', [0.5, 2, 3.5]],
  ['squares', 5, 1, '[np.sum((y - shadow)**2)]', [1.5]],
  ['squares', 6, 1, 'y - shadow', [-0.5, 1, -0.5]],
  ['squares', 6, 1, '[(y - (0.7*np.array(ones) + 0.2*np.array(places))) @ ones, (y - (0.7*np.array(ones) + 0.2*np.array(places))) @ places]', [6 - 3 * 0.7, 3 - 2 * 0.2]],
  ['squares', 7, 0, '[m, h, total]', [1.5, 2, 1.5]],
  ['derivative', 2, 0, '[slope]', [1.5]],
  ['derivative', 3, 0, '[secant(h)]', [1.125]],
  ['derivative', 4, 0, '[secant(h)]', [1.0025]],
  ['derivative', 5, 0, '[slope]', [1]],
  ['derivative', 6, 0, '[tangent(a)]', [-1]],
  ['gradient', 4, 0, 'up', [-0.5, 1]],
  ['gradient', 6, 0, 'up', [0, 0]],
  ['gradient', 7, 0, '[np.hypot(*up)]', [1]],
  ['polar', 1, 0, '[size_of(r, h)]', [0.25]],
  ['polar', 1, 1, '[size_of(r, h)]', [0.3125]],
  ['polar', 2, 1, '[size_of(r, h), size_of(r, h)/h**2]', [0.8125, 3.25]],
  ['polar', 3, 1, '[r*h, (r + h)*h]', [1.5, 1.75]],
  ['polar', 4, 1, '[size_of(r, h)/h**2]', [3.05]],
  ['polar', 5, 1, '[np.linalg.det(J), np.linalg.det(h*J), size_of(r, h)]', [3, 0.75, 0.8125]],
  ['polar', 6, 0, '[size_up_to(2*np.pi)]', [6 * Math.PI]],
  ['polar', 6, 1, '[size_up_to(2*np.pi)]', [9 * Math.PI]],
  ['logarithm', 3, 1, '[round(np.log10(b), 3), round(1/np.log10(b), 2)]', [0.301, 3.32]],
  ['logarithm', 6, 0, '[b**7 < 0.01, b**6 < 0.01]', [1, 0]],
  ['cone', 2, 1, '[curve.eccentricity]', [0]],
  ['cone', 7, 1, '[curve.eccentricity]', [Math.SQRT2 * Math.sin(Math.PI / 18)]],
  ['planes', 3, 0, 'point', [1, 1, 1]],
  ['lines', 2, 0, '[size]', [Math.sqrt(34)]],
  ['lines', 3, 0, '[size]', [3]],
  ['lines', 3, 0, 'b', [1, -2.4, 1.8]],
  ['lines', 4, 0, 'n', [0, -4, 3]],
  ['lines', 5, 0, '[size, q @ n]', [3, 15]],
  ['lines', 6, 0, '[size]', [Math.sqrt(10)]],
  // With the numbers of SciPy and scikit-learn. Those that come from a sample are rounded as in the text
  ['means', 3, 1, '[round(bars(n).std(), 2)]', [0.18]],
  ['means', 4, 1, '[round(bars(n).std(), 1)]', [0.1]],
  ['confidence', 3, 0, '[intervals(count)]', [98]],
  ['confidence', 3, 1, '[hits[:100].sum(), hits[:20].sum()]', [98, 19]],
  ['confidence', 4, 1, '[round(share[-1], 2)]', [0.94]],
  ['coin', 3, 1, '[chance(heads)]', [0.05688793364098]],
  ['coin', 4, 1, '[chance(heads)]', [0.0352002002177]],
  // How many of the coins have at most 39 or at least 61 heads
  ['coin', 4, 1, "[round(990 * chance(heads)), round(10 * (distribution('binomial', 100, 0.6).sf(60) + distribution('binomial', 100, 0.6).cdf(39)))]", [35, 5]],
  ['coin', 5, 1, '[p]', [0.02844396682049]],
  ['coin', 6, 1, '[chance(heads)]', [0.36820161732670]],
  ['coin', 6, 1, "[distribution('binomial', 100, 0.55).pdf(55) > distribution('binomial', 100, 0.5).pdf(55)]", [1]],
  ['coin', 7, 1, "[round(2 * distribution('binomial', 1000, 0.5).sf(549), 5)]", [0.00173]],
  ...[1, 2, 3, 4].map(which => ['anscombe', [1, 4, 5, 6][which - 1], 0, '[round(correlation(x, y), 2), x.mean(), round(y.mean(), 2), x.var(ddof=1)]', [0.82, 9, 7.5, 11]] as [string, number, number, string, number[]]),
  ['anscombe', 2, 0, '[round(draw_regression(x, y).slope, 2), round(draw_regression(x, y).intercept, 2)]', [0.5, 3]],
  ['anscombe', 3, 0, '[round(draw_regression(x, y).reach(9), 2), round(draw_regression(x, y).reach(9, True), 2)]', [0.84, 2.92]],
  ['anscombe', 4, 0, 'np.sign(draw_regression(x, y).residuals[np.argsort(x)])', [-1, -1, 1, 1, 1, 1, 1, 1, 1, -1, -1]],
  ['anscombe', 5, 0, '[round(slope, 3), round(height, 3), rest.sum()]', [0.345, 4.006, 10]],
  ['anscombe', 6, 0, '[draw_regression(x, y).residuals[x.argmax()], (x == 8).sum()]', [0, 10]],
  ['components', 1, 1, '[round(100*share_of(angle), 1)]', [67.7]],
  ['components', 1, 1, '[round(100*(1 - share_of(angle)), 1)]', [32.3]],
  ['components', 2, 1, '[round(100*share_of(angle))]', [13]],
  ['components', 3, 1, '[round(100*share_of(angle), 1), round(100*pca(points).shares[0], 1), round(np.degrees(np.arctan2(*pca(points).directions[0][::-1])))]', [87, 87, 31]],
  ['components', 5, 1, '[round(100*pca(points * [1, unit]).shares[0], 1)]', [99]],
  ['components', 6, 1, '[round(100*one, 1) for one in shares[:2]]', [36.2, 19.2]],
  ['components', 6, 1, "[round(100*pca(dataset('wine').matrix()).shares[0], 1), np.abs(pca(dataset('wine').matrix()).directions[0]).argmax()]", [99.8, 12]],
  ['descent', 2, 0, 'way.ravel()', [4, 1.5, 3.6, 0.9]],
  ['descent', 2, 1, 'heights', [12.5, 8.1]],
  ['descent', 3, 1, '[round(heights[-1], 2)]', [0.12]],
  ['descent', 4, 1, '[round(heights[-1], 2)]', [4.77]],
  ['descent', 7, 1, '[round(heights[-1], 2)]', [0.97]],
  ['overfitting', 1, 1, '[round(seen[int(degree)], 2)]', [0.74]],
  ['overfitting', 2, 1, '[round(seen[int(degree)], 2)]', [0.23]],
  ['overfitting', 3, 1, '[round(seen[int(degree)], 2)]', [0.05]],
  ['overfitting', 4, 1, '[round(unseen[int(degree)])]', [8]],
  // Between the first and the last of the points that it has learned from
  ['overfitting', 4, 1, '[round(fit_polynomial(x, y, one).error(*np.array([new_x, new_y])[:, (new_x > x.min()) & (new_x < x.max())]), 1) for one in (12, 5)]', [1, 0.4]],
  ['overfitting', 5, 1, '[unseen.argmin(), (np.diff(seen) <= 1e-9).all()]', [5, 1]],
  ['overfitting', 6, 1, '[abs(seen[12] - 0.35) < 0.04, abs(unseen[12] - 0.35) < 0.04, abs(unseen[12] - unseen[5]) < 0.01]', [1, 1, 1]],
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
    expect(names('cone', 1, 'picture(angle)')).toEqual(['Circle', 'Circle', 'Ellipse', 'Parabola', 'Hyperbola', 'Hyperbola', 'Ellipse'])
  })
  it('gives the quadrics their names', () => {
    expect(names('quadrics', 0, 'surface')).toEqual(['Sphere', 'Ellipsoid', 'Hyperboloid of one sheet', 'Cone', 'Hyperboloid of two sheets', 'Circular cylinder', 'Hyperbolic paraboloid', 'Hyperbolic cylinder'])
  })
  it('has the spread of the groups', () => {
    const spread = (step: number, sliders: Record<string, number> = {}) => {
      const [frame] = atStep(lessonBoard('clusters')!, step - 1).frames
      const code = `${frame.code}\nprint(draw_k_means(points, ${step <= 4 ? '3, step=moves, start=first' : 'k'}).spread)`
      return Number(run(frame, { ...slidersOf(frame), ...sliders }, code).output)
    }
    const way = Array.from({ length: 13 }, (_, move) => spread(3, { move }))
    way.slice(1).forEach((one, move) => expect(one).toBeLessThanOrEqual(way[move] + 1e-9))
    expect(way.at(-1)).toBeCloseTo(237.52, 1)
    expect(Math.round(spread(4))).toBe(987)
    expect(Math.round(spread(5))).toBe(238)
    // It bends at three groups
    const [one, two, three, four, five, six] = [1, 2, 3, 4, 5, 6].map(k => spread(6, { k }))
    expect(one - two).toBeGreaterThan(700)
    expect(two - three).toBeGreaterThan(700)
    for (const fall of [three - four, four - five, five - six]) {
      expect(fall).toBeGreaterThan(0)
      expect(fall).toBeLessThan(40)
    }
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
      id: 1, frame: frame.id, code: change(frame.code), sliders: { ...slidersOf(frame), ...sliders }, axes: axesOf(frame), view: frame.mode === '2d' ? VIEW_2D : VIEW_3D, center: CENTER, draft: false,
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
  /** The size of what is really drawn in the plane, from the corners of its cells. */
  const drawnArea = (step: number, sliders: Record<string, number>) => {
    const [, frame] = atStep(lessonBoard('polar')!, step - 1).frames
    const { scene } = run(frame, { ...slidersOf(frame), ...sliders })
    return scene.flatMap(one => (one.type === 'area' ? [one] : [])).reduce((all, { points, ends }) => {
      let start = 0
      for (const end of ends) {
        let cell = 0
        for (let corner = start; corner < end; corner++) {
          const next = corner + 1 === end ? start : corner + 1
          cell += (points[2 * corner] * points[2 * next + 1] - points[2 * next] * points[2 * corner + 1]) / 2
        }
        all += Math.abs(cell)
        start = end
      }
      return all
    }, 0)
  }
  it('polar: the picture is as large as the text says, and as the square at r = 0.75', () => {
    expect(drawnArea(1, {})).toBeCloseTo(0.3125, 3)
    expect(drawnArea(2, {})).toBeCloseTo(0.8125, 3)
    expect(drawnArea(6, {})).toBeCloseTo(9 * Math.PI, 1)
    expect(drawnArea(7, { r: 0.75 })).toBeCloseTo(0.25, 3)
  })
  it('polar: the arrows are the columns of the derivative, times h', () => {
    for (const [r, angle, h] of [[3, 0.5, 0.5], [1.5, 4, 0.3], [0, 1, 0.5]]) {
      const [, frame] = atStep(lessonBoard('polar')!, 4).frames
      const arrows = run(frame, { ...slidersOf(frame), r, angle, h }).scene.flatMap(one => (one.type === 'vector' ? [one] : []))
      const columns = [[Math.cos(angle), Math.sin(angle)], [-r * Math.sin(angle), r * Math.cos(angle)]].slice(0, r > 0 ? 2 : 1)
      expect(arrows).toHaveLength(columns.length)
      arrows.forEach(({ start, end }, index) => {
        for (const axis of [0, 1]) {
          expect(start[axis]).toBeCloseTo(r * [Math.cos(angle), Math.sin(angle)][axis], 9)
          expect(end[axis]! - start[axis]!).toBeCloseTo(h * columns[index][axis], 9)
        }
      })
    }
  })
  it('logarithm: the steps up are equally long, and end on the curve', () => {
    const [, frame] = atStep(lessonBoard('logarithm')!, 2).frames
    const arrows = run(frame, slidersOf(frame)).scene.flatMap(one => (one.type === 'vector' ? [one] : []))
    const up = arrows.filter(({ start, end }) => Math.abs(end[0] - start[0]) < 1e-9)
    expect([arrows.length, up.length]).toEqual([12, 6])
    up.forEach(({ start, end }, x) => {
      expect(end[1]! - start[1]!).toBeCloseTo(Math.log10(2), 9)
      expect([...end]).toEqual([expect.closeTo(x + 1, 9), expect.closeTo((x + 1) * Math.log10(2), 9)])
    })
  })
  it('logarithm: 5 · 2ˣ goes through both points', () => {
    const [, frame] = atStep(lessonBoard('logarithm')!, 6).frames
    const { scene } = run(frame, { ...slidersOf(frame), b: 2, c: 5 })
    const curve = scene.find(one => one.type === 'curve')!
    const points = scene.find(one => one.type === 'points')!
    // The scene has places in the plane, where the axis is the logarithm. There the curve is a line
    expect([...points.points].map(value => Number(value.toFixed(6)))).toEqual([0, Number(Math.log10(5).toFixed(6)), 4, Number(Math.log10(80).toFixed(6))])
    for (let at = 0; at < curve.points.length; at += 2) expect(curve.points[at + 1]).toBeCloseTo(Math.log10(5) + curve.points[at] * Math.log10(2), 6)
  })
  it('planes: the point runs away, or it stays', () => {
    expect(numbers('planes', { w: 0.9, d: 2 }, 'point')[0]).toBeCloseTo(-3.5, 6)
    for (const w of [-1, 0, 0.9, 2]) numbers('planes', { w, d: 3 }, 'point').forEach((one, index) => expect(one).toBeCloseTo([1.5, 1.5, 0][index], 6))
  })
  it('anscombe: a perfect parabola has no correlation', () => {
    const { error, output } = attempt('anscombe', { which: 1 }, code => `${code.replace('= points_of(which)\n', '= points_of(which)\ny = (x - 9)**2 / 4\n')}\nprint(correlation(x, y))`)
    expect(error).toBeNull()
    expect(Number(output)).toBeCloseTo(0, 9)
  })
  it('confidence: five values that are not normal give too few hits', () => {
    const { error, output } = attempt('confidence', {}, code => `${code}\nprint(*[draw_intervals(one, 5, 1000, seed=2) for one in (given, distribution('exponential', 5))])`)
    expect(error).toBeNull()
    const [normal, skewed] = output.trim().split(' ').map(Number)
    expect(normal).toBeGreaterThan(930)
    expect(skewed).toBeLessThan(910)
  })
  it('clusters: a column with large numbers decides alone', () => {
    const { error, output } = attempt('clusters', {}, code => code.replace('if step == 1:', 'points = points * [0.1, 1]\nif step == 1:')
      .replace('draw_k_means(points, k)', 'labels = draw_k_means(points, k).labels\n    print([int(max(np.bincount(labels[at:at + 60]))) for at in (0, 60, 120)])'))
    expect(error).toBeNull()
    // Each lower group is in two parts now, and only the upper one is nearly whole
    const [left, up, right] = JSON.parse(output) as number[]
    expect(up).toBeGreaterThan(50)
    expect(Math.max(left, right)).toBeLessThan(45)
  })
  it('means: the first bar is the highest for single values, as the curve says', () => {
    for (const seed of [1, 2, 50, 100]) {
      const [, frame] = atStep(lessonBoard('means')!, 0).frames
      const { scene } = run(frame, { ...slidersOf(frame), seed })
      const areas = scene.flatMap(one => (one.type === 'area' ? [[...one.points]] : []))
      const heights = areas.flatMap(points => Array.from({ length: points.length / 8 }, (_, at) => points.slice(8 * at, 8 * at + 8)))
        .map(corners => [corners[0], Math.max(corners[1], corners[5])])
        .sort(([a], [b]) => a - b)
      expect(heights[0][0]).toBeCloseTo(0, 9)
      expect(heights[0][1]).toBeGreaterThan(heights[1][1])
    }
  })
  it('confidence: 99% needs longer intervals, and four times the values make them a little less than half as long', () => {
    const length = (step: number, sliders = {}) => {
      const [frame] = atStep(lessonBoard('confidence')!, step - 1).frames
      const { output } = run(frame, { ...slidersOf(frame), ...sliders }, 'values = distribution("normal", 5, 2).sample((2000, int(n)), seed)\nprint((distribution("t", n - 1).ppf((1 + level) / 2) * values.std(axis=1, ddof=1) / n**0.5).mean())\ndraw_points([[0, 0]])')
      return Number(output)
    }
    expect(length(6)).toBeGreaterThan(1.3 * length(5))
    const part = length(6, { n: 40 }) / length(6)
    expect(part).toBeGreaterThan(0.38)
    expect(part).toBeLessThan(0.5)
  })
  it('descent: 0.4 gives the lowest height in 20 steps', () => {
    const [, frame] = atStep(lessonBoard('descent')!, 7).frames
    const height = (rate: number) => Number(run(frame, { ...slidersOf(frame), rate }, `${frame.code}\nprint(heights[-1])`).output)
    const rates = Array.from({ length: 60 }, (_, at) => (at + 1) / 100)
    const heights = rates.map(height)
    expect(rates[heights.indexOf(Math.min(...heights))]).toBe(0.4)
  })
  it('descent: both directions shrink equally fast at the rate 0.4', () => {
    const { error, output } = attempt('descent', { rate: 0.4, n: 1 }, code => `${code}\nprint([round(float(v), 9) for v in way[1] / way[0]])`)
    expect(error).toBeNull()
    expect(JSON.parse(output)).toEqual([0.6, -0.6])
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
