import { beforeAll, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { createFilm } from '../../src/core/board/film'
import { drawnOf } from '../../src/core/board/scene'
import { GIVE_DRAWN, textsIn, waysFor, withChange, withName, writeMotion } from '../../src/core/code/animating'
import { startPython, VIEW_2D, VIEW_3D } from './python'

/** What the form for animations writes, with the real Python. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

const run = (code: string, mode: '2d' | '3d') => {
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  const { error, scene, timeline } = session.run({ id: 1, frame: 'f', code, sliders: { a: 2 }, axes: axesOf(view), view, draft: false, center: mode === '2d' ? [0, 0] : [0, 0, 0] })
  return { error: error && `${code}\n${error.message}`, scene, timeline }
}

const LINES: readonly (readonly [code: string, mode: '2d' | '3d'])[] = [
  ['draw([2, a])', '2d'], ['draw([2, 1, 1])', '3d'], ['draw_points([[1, 2]])', '2d'], ['draw_points([[1, 2], [2, 1]])', '2d'], ["plot('sin(a*x)', -3, 3)", '2d'],
  ["plot_parametric('cos(t)', 'sin(t)', 0, 6)", '2d'], ["plot_implicit('x**2 + y**2 - 4', -3, 3, -3, 3)", '2d'], ["plot_surface('x*y', -2, 2, -2, 2)", '3d'],
  ["plot_implicit_3d('x**2 + y**2 + z**2 - 4', -3, 3, -3, 3, -3, 3)", '3d'], ["show_text('a point', [1, 1])", '2d'], ["show_text('a title', 'top left')", '2d'],
  ["show_formula(r'\\frac{a}{b}', [0, 2], size=30)", '2d'], ['draw_matrix([[1, 0], [0, 1]], [1, 3])', '2d'], ['draw_polygon([[0, 0], [2, 0], [1, 1]])', '2d'],
  ['fill_determinant([[2, 1], [0, 1]])', '2d'], ['size = fill_determinant([[2, 1], [0, 1]])', '2d'], ['draw_circle([0, 0], 1)', '2d'],
]

it('has a line for every function that it gives a name directly', () => {
  for (const name of GIVE_DRAWN) expect(LINES.some(([line]) => line.startsWith(`${name}(`)), name).toBe(true)
})

it.each(LINES)('animates %s in every way that the form offers', (line, mode) => {
  const plain = run(line, mode)
  expect(plain.error).toBeNull()
  const frame = { mode }
  const objects = drawnOf(plain.scene)
  const named = withName(line, 1, objects[0].type, ['a'])
  if ('why' in named) throw new Error(named.why)
  for (const way of waysFor(objects, named.call, frame)) {
    const texts = textsIn(named.call, frame) ?? []
    const written = writeMotion({
      way, numbers: mode === '2d' ? ['1', 'a/2'] : ['1', 'a/2', '0'], angle: '90', axis: 'x', factor: '1.5', color: '#ef4444', into: texts.map(text => (/^[a-z ]+$/.test(text) ? 'b' : text)), time: '2', ease: 'linear', isTogether: false,
    }, named, frame, ['a'])
    expect(written.problems, way).toEqual({})
    const once = withChange(named.code, written, false)
    const { error, scene, timeline } = run(once, mode)
    expect(error, way).toBeNull()
    expect(timeline?.length).toBe(2)
    const end = createFilm({ scene, timeline: timeline! }).at(2)
    if (way === 'disappear') expect(end).toEqual([])
    else expect(drawnOf(end).length, way).toBeGreaterThan(0)
    // The next step begins where this one ended, and something else can happen at the same time
    if (way === 'color') expect(run(withChange(once, { change: `fade_out(${named.name})`, named: {} }, true), mode).error).toBeNull()
  }
})
