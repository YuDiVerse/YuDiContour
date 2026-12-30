import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { pictureAt, type FilmData } from '../../src/core/board/film'
import type { ShownCoordinates } from '../../src/core/board/coordinates'
import type { SceneObject, SceneObjectOf } from '../../src/core/board/scene'
import { isTimeline } from '../../src/core/board/timeline'
import { startPython, VIEW_2D, VIEW_3D } from './python'
import { only } from './reading'

/** What the functions of an animation do, with the real Python. */

let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

const run = (code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates) => {
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  return session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(view), view, draft: false, ...(coordinates && { coordinates }) })
}
function film(code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates): FilmData {
  const { error, scene, timeline, warnings } = run(code, mode, coordinates)
  expect({ error, warnings }).toEqual({ error: null, warnings: [] })
  expect(isTimeline(timeline, scene)).toBe(true)
  return { scene, timeline: timeline! }
}
const messageOf = (code: string, mode: '2d' | '3d' = '2d', coordinates?: ShownCoordinates) => run(code, mode, coordinates).error?.message.replace(/^\w+Error: /, '')
const at = <T extends SceneObject['type']>(one: FilmData, time: number, type: T): SceneObjectOf<T>[] => only(pictureAt(one, time), type)

it('draws the same as before without play, and has no timeline', () => {
  const { scene, timeline } = run('v = draw([2, 1])\nplot("x", -5, 5)')
  expect(timeline).toBeUndefined()
  expect(scene.map(({ type }) => type)).toEqual(['vector', 'curve'])
})

describe('the example from the agreement', () => {
  it('goes through all of its steps', () => {
    const one = film(`
v = draw([2, 1], color='#22c55e')
p = plot('tan(x)', -5, 5)
wait(0.5)
play(v.to([1, 3]), v.color('#ef4444'), time=2)
play(p.to(plot('sin(x)', -5, 5)))
play(v.move([1, 0]))
play(v.rotate(np.pi/2), ease='slow end')
play(v.scale(2), p.opacity(0.3))
play(change(lambda t:
    plot(lambda x: np.sin(x + t), -5, 5),
    0, 2*np.pi), time=3)
play(fade_in(draw([1, 1])), fade_out(v))`)
    expect(one.timeline.steps.map(({ from, to, line }) => [from, to, line])).toEqual([[0.5, 2.5, 5], [2.5, 3.5, 6], [3.5, 4.5, 7], [4.5, 5.5, 8], [5.5, 6.5, 9], [6.5, 9.5, 10], [9.5, 10.5, 13]])
    expect(at(one, 0, 'vector')).toMatchObject([{ start: [0, 0], end: [2, 1], color: '#22c55e' }])
    expect(at(one, 1.5, 'vector')).toMatchObject([{ end: [1.5, 2] }])
    expect(at(one, 2.5, 'vector')).toMatchObject([{ end: [1, 3], color: '#ef4444' }])
    expect(at(one, 4.5, 'vector')).toMatchObject([{ start: [1, 0], end: [2, 3] }])
    const [turned] = at(one, 5.5, 'vector')
    expect([...turned.start, ...turned.end]).toEqual([1, 0, -2, 1].map(value => expect.closeTo(value, 12)))
    const [grown] = at(one, 6.5, 'vector')
    expect([...grown.start, ...grown.end]).toEqual([1, 0, -5, 2].map(value => expect.closeTo(value, 12)))
    expect(at(one, 6.5, 'curve')[0].color).toBe('#3b82f64d')
    expect(at(one, 8, 'curve')).toHaveLength(2)
    expect(at(one, 10.5, 'vector')).toMatchObject([{ end: [1, 1] }])
  })
})

describe('when something is there', () => {
  it('is there from the start when it was drawn before a play, and else after it', () => {
    const one = film('draw([1, 0])\nwait(1)\ndraw([0, 1])\nwait(1)')
    expect([0, 0.99, 1, 2].map(time => at(one, time, 'vector').length)).toEqual([1, 1, 2, 2])
  })

  it('waits with something that appears later, although it was drawn at the start', () => {
    const one = film('a = draw([1, 0])\nb = draw([0, 1])\nplay(fade_in(a))\nplay(fade_in(b))')
    expect([0, 0.5, 1, 1.5, 2].map(time => at(one, time, 'vector').length)).toEqual([0, 1, 1, 2, 2])
  })

  it('never shows the other drawing by itself', () => {
    const one = film('a = draw([1, 0])\nb = draw([0, 1])\nwait(1)\nplay(a.to(b))')
    expect([0, 1, 1.5, 2].map(time => at(one, time, 'vector').length)).toEqual([1, 1, 1, 1])
  })

  it('can disappear and come back', () => {
    const one = film('a = draw([1, 0])\nplay(fade_out(a))\nplay(fade_in(a))')
    expect([0, 1, 2].map(time => at(one, time, 'vector').length)).toEqual([1, 0, 1])
  })
})

describe('one name for several things', () => {
  it('works for a function that gives a number', () => {
    const one = film("with drawing() as area:\n    d = fill_determinant([[2, 1], [0, 1]])\nassert d * 3 == 6\nplay(area.color('#ef4444'))\nplay(fade_out(area))")
    // It stays as transparent as it was
    expect(at(one, 1, 'determinant')[0].color).toBe('#ef444480')
    expect(at(one, 2, 'determinant')).toHaveLength(0)
  })

  it('turns several things around their common middle', () => {
    const one = film('with drawing() as both:\n    draw_points([[1, 0]])\n    draw_points([[3, 0]])\nplay(both.rotate(np.pi))')
    const places = at(one, 1, 'points').map(({ points }) => [...points])
    expect(places).toEqual([[expect.closeTo(3, 12), expect.closeTo(0, 12)], [expect.closeTo(1, 12), expect.closeTo(0, 12)]])
  })

  it('has as many things afterwards as the other drawing', () => {
    const one = film('a = draw([1, 0])\nwith drawing() as b:\n    draw([0, 1])\n    draw([0, 2])\nplay(a.to(b))\nplay(a.move([1, 0]))\nplay(fade_out(a))')
    expect([0, 1, 2, 3].map(time => at(one, time, 'vector').length)).toEqual([1, 2, 2, 0])
    expect(at(one, 2, 'vector').map(({ start }) => start)).toEqual([[1, 0], [1, 0]])
  })
})

describe('change()', () => {
  it('draws only its ends while a slider moves', () => {
    const code = 'play(change(lambda t: draw([t, 1]), 0, 2))'
    const draft = session.run({ id: 1, frame: 'f', code, sliders: {}, axes: axesOf(VIEW_2D), view: VIEW_2D, draft: true })
    expect(draft.scene).toHaveLength(2)
    expect(at({ scene: draft.scene, timeline: draft.timeline! }, 1, 'vector')).toMatchObject([{ end: [2, 1] }])
    expect(run(code).scene.length).toBeGreaterThan(10)
  })

  it('goes on from where it ended', () => {
    const one = film('c = change(lambda t: draw([t, 1]), 0, 2)\nplay(c)\nplay(c.to(3), ease="linear")\nplay(fade_out(c))')
    expect(at(one, 1, 'vector')).toMatchObject([{ end: [2, 1] }])
    expect(at(one, 1.5, 'vector')[0].end[0]).toBeCloseTo(2.5, 12)
    expect(at(one, 3, 'vector')).toHaveLength(0)
  })

  it('has exact pictures at its ends and moves smoothly between them', () => {
    const one = film('play(change(lambda t: draw([t, 1]), 0, 2), time=2)')
    expect(at(one, 1, 'vector')[0].end[0]).toBeCloseTo(1, 12)
    expect(at(one, 0.5, 'vector')[0].end[0]).toBeCloseTo(2 * 0.15625, 12)
  })

  it('shows more and fewer things as the function draws them', () => {
    const one = film('c = change(lambda t: [draw([k, 1]) for k in range(int(t))], 1, 3, states=2)\nplay(c, ease="linear")\nplay(c.to(1))')
    expect([0, 0.6, 1, 2].map(time => at(one, time, 'vector').length)).toEqual([1, 2, 3, 1])
  })

  it('does not draw a line across a pole that moves', () => {
    const one = film('play(change(lambda t: plot(lambda x: np.tan(x + t), -5, 5), 0, 1), ease="linear")')
    for (let time = 0; time <= 1; time += 0.017) {
      const [{ points, ends }] = at(one, time, 'curve')
      const isEnd = new Set(ends)
      for (let index = 1; index < points.length / 2; index++) {
        // Tan only goes up
        if (!isEnd.has(index)) expect(points[2 * index + 1]).toBeGreaterThan(points[2 * index - 1])
      }
    }
  })
})

it('keeps the part of a curve that comes into view later', () => {
  const one = film("p = plot('sin(x)', -100, 100)\nplay(p.move([-50, 0]))")
  const { points } = at(one, 1, 'curve')[0]
  expect(points[0]).toBeLessThan(-10)
  expect(points.at(-2)).toBeGreaterThan(10)
  // The part that is needed is as exact as every other curve
  for (let index = 0; index < points.length; index += 2) expect(Math.abs(points[index + 1] - Math.sin(points[index] + 50))).toBeLessThan(1e-9)
})

it('turns a curve around the middle of its range, whatever the user sees', () => {
  const one = film("p = plot('x**2', 0, 40)\nplay(p.rotate(np.pi))")
  const [{ way }] = one.timeline.tracks[0].slice(1)
  expect(way!.turn!.center).toEqual([20, 800, 0])
})

it('turns around an axis in space', () => {
  const one = film('v = draw([1, 0, 0])\nplay(v.rotate(np.pi/2, axis=[0, -2, 0]))', '3d')
  expect(at(one, 1, 'vector')[0].end).toEqual([0, 0, 1].map(value => expect.closeTo(value, 12)))
})

it('goes along bent axes and changes its look at the same time, in both orders', () => {
  for (const both of ["v.to([2, np.pi]), v.color('#ef4444'), v.opacity(0.5)", "v.opacity(0.5), v.color('#ef4444'), v.to([2, np.pi])"]) {
    const one = film(`v = draw([2, 0], color='#ef4444')\nplay(v.color('#3b82f6'))\nplay(${both}, ease='linear', time=2)`, '2d', { type: 'polar' })
    const shown = [1, 2, 3].map(time => at(one, time, 'vector'))
    expect(shown.map(({ length }) => length)).toEqual([1, 1, 1])
    expect(shown[0][0]).toMatchObject({ color: '#3b82f6' })
    expect(shown[1][0].end[1]).toBeCloseTo(2, 1)
    expect(shown[1][0].color.slice(7)).toBe('bf')
    expect(shown[2][0]).toMatchObject({ end: [expect.closeTo(-2, 9), expect.closeTo(0, 9)], color: '#ef444480' })
  }
})

it('keeps the look and the place of a change() that goes on', () => {
  const one = film("c = change(lambda t: draw([t, 1]), 0, 2)\nplay(c)\nplay(c.move([3, 0]), c.color('#ef4444'))\nplay(c.to(3), ease='linear')")
  expect(at(one, 2, 'vector')).toMatchObject([{ start: [3, 0], end: [5, 1], color: '#ef4444' }])
  expect(at(one, 2.5, 'vector')).toMatchObject([{ start: [3, 0], end: [5.5, 1], color: '#ef4444' }])
  expect(at(one, 3, 'vector')).toMatchObject([{ start: [3, 0], end: [6, 1], color: '#ef4444' }])
})

it('says so when a change() draws nothing, and goes on', () => {
  expect(run('play(change(lambda t: None, 0, 1))')).toMatchObject({ error: null, warnings: ['Line 1: change() has drawn nothing'] })
})

it('means by a name whatever came to it, also after two drawings with other numbers of things', () => {
  const both = (text: string) => `with drawing() as b:\n    draw([0, 1])\n    show_text('${text}', [1, 1])\n`
  const one = film(`v = draw([1, 0])\n${both('one')}play(v.to(b))\nplay(v.to(show_text('two', [0, 0])))\nplay(fade_out(v))`)
  expect(at(one, 2, 'text')).toMatchObject([{ text: 'two' }])
  expect(at(one, 2, 'vector')).toEqual([])
  expect(pictureAt(one, 3)).toEqual([])
})

it('goes along the axes in bent coordinates', () => {
  const one = film('v = draw([2, 0])\nplay(v.to([2, np.pi]), ease="linear", time=2)', '2d', { type: 'polar' })
  for (const time of [0, 0.5, 1, 1.5, 2]) expect(at(one, time, 'vector')[0].end).toEqual([expect.closeTo(2 * Math.cos(time / 2 * Math.PI), 1), expect.closeTo(2 * Math.sin(time / 2 * Math.PI), 1)])
})

describe('formulas', () => {
  const PYTHAGORAS = "f = show_formula('a^2 + b^2 = c^2', [0, 2])\n"

  it('turns one into another one, and says what the author has named', () => {
    const one = film(`${PYTHAGORAS}play(f.to(show_formula('a^2 = c^2 - b^2', [0, 2]), pairs={'a': 'c'}))`)
    expect(one.timeline.tracks[0][1].way).toMatchObject({ names: [['a', 'c']] })
    expect(at(one, 0.5, 'formula')).toMatchObject([{ into: { from: { formula: 'a^2 + b^2 = c^2' }, to: { formula: 'a^2 = c^2 - b^2' }, part: 0.5, names: [['a', 'c']] } }])
    expect(at(one, 1, 'formula')).toMatchObject([{ formula: 'a^2 = c^2 - b^2' }])
    expect(at(one, 1, 'formula')[0].into).toBeUndefined()
  })

  it('gives a part a colour and a frame, and takes the frame away', () => {
    const one = film(`${PYTHAGORAS}play(f.part('b^2').color('#ef4444'), f.part('b^2').box())\nplay(f.part('b^2').box(None))`)
    const marks = (time: number) => at(one, time, 'formula')[0].marks
    expect(marks(0)).toBeUndefined()
    expect(marks(0.5)).toEqual([{ part: 'b^2', color: '#ef4444', strength: 0.5, box: '#f59e0b', drawn: 0.5 }])
    expect(marks(1)).toEqual([{ part: 'b^2', color: '#ef4444', box: '#f59e0b' }])
    expect(marks(1.5)).toEqual([{ part: 'b^2', color: '#ef4444', strength: 1, box: '#f59e0b', drawn: 0.5 }])
    expect(marks(2)).toEqual([{ part: 'b^2', color: '#ef4444' }])
  })

  it('gives a part its colour in the same play that changes the formula, in either order, and in a change() that goes on', () => {
    const [to, colour] = ["f.to(show_formula('b + a', [0, 1]))", "f.part('a').color('#ff0000')"]
    const codes = [...[`${to}, ${colour}`, `${colour}, ${to}`].map(both => `f = show_formula('a + b', [0, 1])\nplay(${both})`),
      `f = change(lambda t: show_formula('a + b', [t, 1]), 0, 1)\nplay(f)\nplay(${colour})\nplay(f.to(2))`]
    for (const code of codes) {
      const one = film(code)
      expect(at(one, one.timeline.length, 'formula')).toMatchObject([{ marks: [{ part: 'a', color: '#ff0000' }] }])
    }
  })

  it('writes a formula, a text, a curve and a vector, and none of them is there before', () => {
    const one = film("wait(1)\nplay(write(show_formula('x', [0, 0])), write(show_text('abc', [1, 1])), write(plot('x', -4, 4)), write(draw([2, 1])), ease='linear')")
    expect(pictureAt(one, 1)).toEqual([])
    const half = pictureAt(one, 1.5)
    expect(half.map(object => object.type)).toEqual(['formula', 'text', 'curve', 'vector'])
    expect(half[0]).toMatchObject({ written: 0.5 })
    expect(only(half, 'curve')[0].points.at(-2)).toBeCloseTo(0, 6)
    expect(only(half, 'vector')[0].end).toEqual([1, 0.5])
    expect(pictureAt(one, 2).some(object => 'written' in object)).toBe(false)
  })

  it('becomes a polygon and a circle', () => {
    const one = film("f = show_formula('8', [0, 0], side='center')\nplay(f.to(draw_polygon([[0, 0], [2, 0], [0, 2]])))")
    expect(at(one, 1, 'area')).toHaveLength(1)
    expect(at(one, 1, 'curve')).toHaveLength(1)
    // Without the outlines of the formula it fades
    expect(pictureAt(one, 0.5).map(({ type }) => type)).toContain('formula')
  })
})

describe('says what is wrong', () => {
  it.each([
    ['play(3)', 'play() needs changes such as v.move([1, 0]), not int'],
    ['play(draw([1, 1]))', 'play() needs a change and not a drawing. Write fade_in(…) around it to let it appear, or a change such as v.move([1, 0])'],
    ['play()', 'play() needs a change, such as play(v.move([1, 0])) for v = draw([2, 1])'],
    ['v = draw([1, 1])\nplay(v.move([1, 0]), time=0)', 'play() time must be more than 0, not 0'],
    ['v = draw([1, 1])\nplay(v.move([1, 0]), ease="fast")', "play() ease must be 'smooth', 'linear', 'slow start', 'slow end', not 'fast'"],
    ["f = show_formula('a + b', [0, 0])\nplay(f.part('c').color('#ef4444'))", 'c is not a part of a + b'],
    ["f = show_formula('a + b', [0, 0])\nplay(f.part('a'))", "play() needs a change of the part, such as f.part('b^2').color('#ef4444') or f.part('b^2').box()"],
    ["v = draw([1, 1])\nplay(v.part('a').box())", "part() is for a formula, such as f = show_formula('a^2 + b^2', [0, 2])"],
    ["f = show_formula('a', [0, 0])\nplay(f.to(show_formula('b', [0, 0]), pairs={'c': 'b'}))", 'to() pairs: c is not a part of a'],
    ["v = draw([1, 1])\nplay(v.to(draw([1, 2]), pairs={'a': 'b'}))", 'to() pairs are for a formula that becomes another formula'],
    ["f = show_formula('a', [0, 0])\nplay(f.to(show_formula('b', [0, 0]), pairs=['a', 'b']))", "to() pairs must be such as {'a': 'b'}: a part of the first formula, and what it becomes"],
    ["v = draw([1, 1])\nplay(write(v))\nplay(write(v))", 'write() is for something that is not there, and this is there already'],
    ['wait(400)\nwait(400)', 'An animation can take up to 10 minutes'],
    ['v = draw([1, 1])\nplay(fade_in(v))\nplay(fade_in(v))', 'fade_in() is for something that is not there, and this is there already'],
    ['fade_out(fill_determinant([[1, 0], [0, 1]]))', 'fade_out() needs something drawn, such as v = draw([2, 1]), not the numbers of a drawing. A function that gives numbers gets a name with: with drawing() as v:'],
    ['v = draw([1, 1])\nplay(v.to([1, 0]), v.move([1, 0]))', 'to() cannot change something together with another to(), move(), rotate() or scale(). Write a play() for each of them'],
    ["p = plot('x', 0, 1)\nplay(p.to([1, 0]))", 'to() with numbers is for one vector, one point or one text. Turn everything else into another drawing, such as p.to(plot(…))'],
    ['a = draw([1, 1])\nb = draw([1, 2])\nplay(a.to(b))\nplay(b.move([1, 0]))', 'This is a part of another thing now, because to() or change() has used it. Use the name of the other one'],
    ['play(change(lambda t: play(draw([1, 1]).move([1, 0])), 0, 1))', 'play() cannot be inside of a change(), because no time passes there'],
    ["c = change(lambda t: draw([t, 1]), 0, 1)\nplay(c)\nplay(c.to(3), c.color('#ef4444'))", 'A change() cannot go on while something else changes it. Write a play() for each of them'],
    ['c = change(lambda t: draw([t, 1]), 0, 1)\nplay(c)\nplay(c)', 'This change() was played already. Let it go on to another number, such as c.to(3)'],
    ["t = show_text('a', 'top left')\nplay(t.move([1, 0]))", 'This has no place of its own. A legend and a text in a corner stay where they are'],
    ['v = draw([1, 1])\nplay(v.move([1, 0, 1]))', 'move() by has three numbers, and this frame is in 2D'],
    ['v = draw([1, 1])\nfor k in range(501): play(v.move([1, 0]), time=0.1)', 'An animation can have up to 500 play()'],
    ['a = fill_determinant([[1, 0], [0, 1]])\nplay(a.move([1, 0]))', "'float' object has no attribute 'move'. To change a drawing whose function gives numbers, write it below with drawing() as v: and then v.move(...)"],
  ])('%s', (code, message) => expect(messageOf(code)).toBe(message))

  it('in bent coordinates', () => {
    expect(messageOf('v = draw([1, 1])\nplay(v.move([1, 0]))', '2d', { type: 'polar' })).toBe('move() needs straight axes, and this frame has polar coordinates. Use to() with its new numbers')
  })
})
