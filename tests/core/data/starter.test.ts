import { describe, expect, it } from 'vitest'
import { newFrame } from '../../../src/core/board/create'
import { frameSchema } from '../../../src/core/board/schema'
import { contentTransform } from '../../../src/core/math/frames'
import { frameWithStart, starterFor } from '../../../src/core/data/starter'
import { readTable } from '../../../src/core/data/table'

const start = (text: string, name = 'mine') => {
  const read = readTable(text)
  if ('problem' in read) throw new Error(read.problem.text)
  return starterFor(name, read.table)
}

describe('the first picture of a table', () => {
  it('shows two columns of numbers with the groups of a third one', () => {
    expect(start('kind,height,mass\noak,1,200\nfir,3,600\noak,2,400\n')).toEqual({
      code: "data = dataset('mine')\nscatter(data['height'], data['mass'], group=data['kind'])\nname_axes('height', 'mass')", x: [1, 3], y: [200, 600],
    })
  })

  it('leaves out a column that only counts the rows, and texts that are different in every row', () => {
    expect(start('id,who,a,b\n1,ann,5,8\n2,bob,3,9\n3,cat,4,7\n').code).toContain("scatter(data['a'], data['b'])\n")
    // Years count too, and there they are what the picture is about
    expect(start('year,ppm\n1990,5\n1991,3\n1992,4\n').code).toContain("scatter(data['year'], data['ppm'])")
  })

  it('shows one column of numbers as a histogram, and names as bars', () => {
    expect(start('a\n1\n1\n2\n')).toEqual({ code: "data = dataset('mine')\nhistogram(data['a'], bins=20)\nname_axes('a', 'rows')", x: [1, 2], y: [0, 2] })
    const bars = start('fruit\npear\nplum\npear\n""\n')
    expect(bars).toMatchObject({ x: [0.4, 2.6], y: [0, 2] })
    expect(bars.code).toContain('bar_chart(')
  })

  it('writes names with quotes as texts, so that a file cannot bring code', () => {
    const { code } = start(`"x'], print('hello'), data['",b\\\n1,2\n3,4\n`, "it's")
    expect(code).toBe("data = dataset('it\\'s')\nscatter(data['x\\'], print(\\'hello\\'), data[\\''], data['b\\\\'])\nname_axes('x\\'], print(\\'hello\\'), data[\\'', 'b\\\\')")
  })

  it('has a range also when all numbers are the same, and when there are none', () => {
    expect(start('a,b\n5,1\n5,2\n').x).toEqual([4.5, 5.5])
    expect(start('a,b\n"",""\n"",""\n').code).toContain('print(data)')
  })
})

describe('numbers that a frame cannot show', () => {
  const plain = newFrame({ id: 'a', parentId: null, mode: '2d', origin: [0, 0, 0], bounds: { x: -5, y: -4, width: 10, height: 8 } })

  it('are left out of the picture, such as the time in milliseconds', () => {
    const only = start('time,a,b\n1766620800000,1,5\n1766707200000,2,3\n1766793600000,4,4\n')
    expect(only.code).toContain("scatter(data['a'], data['b'])")
    expect(start('time,a\n1766620800000,1\n1766707200000,2\n').code).toContain("histogram(data['a'], bins=20)")
    expect(start('a\n1e300\n-1e300\n').code).toContain('print(data)')
    expect(start('a,b\n1,1e-200\n2,2e-200\n').code).toContain("histogram(data['a'], bins=20)")
  })

  it('never give a frame that the board refuses', () => {
    for (const cells of [['1766620800000', '1766707200000'], ['1e300', '-1e300'], ['1e-12', '2e-12'], ['999999999999', '999999999999'], ['5e11', '-5e11'], ['1', '1.000000001']]) {
      for (const width of [1e-6, 10, 1e10]) {
        const frame = { ...plain, bounds: { x: 0, y: 0, width, height: width } }
        const made = frameWithStart(frame, 'mine', start(`a,b\n${cells[0]},1\n${cells[1]},2\n`))
        expect(frameSchema.safeParse(made).success, `${cells.join()} in ${width}`).toBe(true)
        expect(made.code).toContain('dataset(')
      }
    }
  })
})

it('gives each axis its own scale, so that everything is in the frame', () => {
  const frame = newFrame({ id: 'a', parentId: null, mode: '2d', origin: [10, 0, 0], bounds: { x: 5, y: -4, width: 10, height: 8 } })
  const { origin, basis, view, bounds } = frameWithStart(frame, 'mine', { code: '', x: [2000, 6000], y: [0, 0.001] })
  const lies = contentTransform({ placement: { origin: [origin[0], origin[1]], basis: [[basis[0][0], 0], [0, basis[1][1]]] }, view: { center: [view.x, view.y], zoom: view.zoom } })
  const at = (x: number, y: number) => [lies.origin[0] + x * lies.basis[0][0], lies.origin[1] + y * lies.basis[1][1]]
  const [low, high] = [at(2000, 0), at(6000, 0.001)]
  expect(low[0]).toBeCloseTo(bounds.x + 0.14 / 1.28 * 10)
  expect(high[0]).toBeCloseTo(bounds.x + 10 - 0.14 / 1.28 * 10)
  expect([low[1], high[1]]).toEqual([expect.closeTo(-4 + 0.14 / 1.28 * 8), expect.closeTo(4 - 0.14 / 1.28 * 8)])
})
