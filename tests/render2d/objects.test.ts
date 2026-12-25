import { expect, it } from 'vitest'
import type { Scene } from '../../src/core/board/scene'
import { outlineOfSign, SIGN_REACH } from '../../src/core/board/sign'
import { SvgContext } from '../../src/export/svg'
import type { Colours } from '../../src/render2d/colours'
import { drawLegends } from '../../src/render2d/legend'
import { drawObjects, type Place, type Stage } from '../../src/render2d/objects'

/** 10 pixels for a unit, with the origin in the middle of 200 × 200 pixels. */
const PLACE: Place = { toScreen: { origin: [100, 100], basis: [[10, 0], [0, -10]] }, visible: { min: [0, 0], max: [200, 200] }, pixel: 1 }

/** The paths of a stage, as numbers for each of their points. */
function pathsOf(scene: Scene, stage: Stage) {
  const ruler = { measureText: () => ({ width: 0 }) } as unknown as CanvasRenderingContext2D
  const ctx = new SvgContext({ width: 200, height: 200 }, ruler)
  drawObjects(ctx as unknown as CanvasRenderingContext2D, scene, stage, PLACE)
  const { documentElement: root } = new DOMParser().parseFromString(ctx.finish('', '', 200, 200), 'image/svg+xml')
  return [...root.querySelectorAll('path')].map(path => path.getAttribute('d')!)
}

it('fills the polygons of an area as one path, cut to what can be seen', () => {
  const scene: Scene = [{
    type: 'area', color: '#ff000080', points: Float64Array.of(0, 0, 1, 0, 0, 1, 2, 0, 1e5, 0, 1e5, 1, 2, 1, 50, 50, 51, 50, 50, 51), ends: Uint32Array.of(3, 7, 10),
  }]
  const [path, ...rest] = pathsOf(scene, 'areas')
  expect(rest).toEqual([])
  // The third one is outside, and the second one ends 4 pixels after the border
  expect(path.split('Z').filter(Boolean)).toEqual(['M100 100L110 100L100 90', expect.stringMatching(/^M/) as string])
  const across = [...path.split('Z')[1].matchAll(/[ML]([\d.-]+) /g)].map(([, x]) => Number(x))
  expect([Math.min(...across), Math.max(...across)]).toEqual([120, 204])
})

it('draws many arrows as two paths, with every tip at its end', () => {
  const scene: Scene = [{ type: 'arrows', dimension: 2, color: '#ff0000', points: Float64Array.of(0, 0, 5, 0, 0, 0, 0, 5, 90, 90, 95, 90, 1, 1, 1, 1) }]
  const [lines, heads, ...rest] = pathsOf(scene, 'arrows')
  expect(rest).toEqual([])
  expect(lines.match(/M/g)).toHaveLength(2)
  expect(heads).toContain('M150 100L')
  expect(heads).toContain('M100 50L')
  // Without a length it is a dot
  expect(heads.match(/A/g)).toHaveLength(2)
})

it('draws points of one colour as one path, and transparent or coloured ones one by one', () => {
  const points = Float64Array.of(0, 0, 1, 1, 500, 500)
  const one = (more: object): Scene => [{ type: 'points', dimension: 2, points, size: 10, color: '#ff0000', ...more }]
  expect(pathsOf(one({}), 'points')).toEqual(['M105 100M105 100A5 5 0 1 1 95 100A5 5 0 1 1 105 100ZM115 90M115 90A5 5 0 1 1 105 90A5 5 0 1 1 115 90Z'])
  expect(pathsOf(one({ color: '#ff000080' }), 'points')).toHaveLength(2)
  expect(pathsOf(one({ colors: Uint8Array.of(1, 2, 3, 255, 1, 2, 3, 255, 1, 2, 3, 255) }), 'points')).toHaveLength(2)
  // A square and the two sides of a ring, of which one goes the other way round
  expect(pathsOf(one({ sign: 'square', points: points.slice(0, 2) }), 'points')).toEqual(['M95.7 95.7L104.3 95.7L104.3 104.3L95.7 104.3Z'])
  expect(pathsOf(one({ sign: 'ring', points: points.slice(0, 2) }), 'points')[0].match(/M/g)).toHaveLength(2)
})

it('gives every sign the same area as a circle, to a tenth', () => {
  const area = (corners: readonly (readonly [number, number])[]) =>
    corners.reduce((sum, [x, y], index) => { const [u, v] = corners[(index + 1) % corners.length]; return sum + (x * v - u * y) / 2 }, 0)
  for (const sign of ['square', 'triangle', 'diamond'] as const) {
    const [corners] = outlineOfSign(sign)
    expect(Math.abs(Math.abs(area(corners)) / Math.PI - 0.95), sign).toBeLessThan(0.05)
    for (const [x, y] of corners) expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThanOrEqual(SIGN_REACH)
  }
  const [outside, hole] = outlineOfSign('ring')
  expect(area(outside) * area(hole)).toBeLessThan(0)
})

it('writes a legend into the corner of its frame as text, whatever the text is', () => {
  const ruler = { measureText: (text: string) => ({ width: 7 * text.length }) } as unknown as CanvasRenderingContext2D
  const draw = (width: number) => {
    const ctx = new SvgContext({ width: 400, height: 300 }, ruler)
    const scene: Scene = [{ type: 'legend', title: 'Species', entries: [{ text: '<img src=x onerror=alert(1)>', color: '#ff0000', sign: 'square' }] }]
    const colours = { panel: '#ffffff', border: '#000000', text: '#000000', label: '#000000' } as Colours
    drawLegends(ctx as unknown as CanvasRenderingContext2D, scene, { min: [0, 0], max: [width, 300] }, null, colours, text => 7 * text.length)
    return new DOMParser().parseFromString(ctx.finish('', '', 400, 300), 'image/svg+xml').documentElement
  }
  const root = draw(400)
  expect([...root.querySelectorAll('text')].map(text => text.textContent)).toEqual(['Species', '<img src=x onerror=alert(1)>'])
  expect(root.querySelector('img, image')).toBeNull()
  // In a small frame it would hide what it explains
  expect(draw(200).querySelectorAll('text')).toHaveLength(0)
})

it('draws a heat map in a frame that is nearly a line without an error', () => {
  const cells: Scene = [{ type: 'cells', corner: [0, 0], size: [2, 2], columns: 2, rows: 2, colors: new Uint8Array(16) }]
  const calls: string[] = []
  const ctx = new Proxy({}, { get: (_, name) => () => { calls.push(String(name)) }, set: () => true }) as CanvasRenderingContext2D
  // One of them is the double of the other, up to the last digit of the computer
  const basis: Place['toScreen']['basis'] = [[0.1, 0.1 * 3], [0.2, 0.6]]
  expect(basis[0][0] * basis[1][1]).not.toBe(basis[0][1] * basis[1][0])
  drawObjects(ctx, cells, 'areas', { ...PLACE, toScreen: { origin: [100, 100], basis } })
  expect(calls).not.toContain('drawImage')
})
