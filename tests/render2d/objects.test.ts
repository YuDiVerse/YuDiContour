import { expect, it } from 'vitest'
import type { Scene } from '../../src/core/board/scene'
import { SvgContext } from '../../src/export/svg'
import { drawObjects, type Place } from '../../src/render2d/objects'

/** 10 pixels for a unit, with the origin in the middle of 200 × 200 pixels. */
const PLACE: Place = { toScreen: { origin: [100, 100], basis: [[10, 0], [0, -10]] }, visible: { min: [0, 0], max: [200, 200] }, pixel: 1 }

/** The paths of a stage, as numbers for each of their points. */
function pathsOf(scene: Scene, stage: 'areas' | 'curves' | 'rest') {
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
  const [lines, heads, ...rest] = pathsOf(scene, 'rest')
  expect(rest).toEqual([])
  expect(lines.match(/M/g)).toHaveLength(2)
  expect(heads).toContain('M150 100L')
  expect(heads).toContain('M100 50L')
  // Without a length it is a dot
  expect(heads.match(/A/g)).toHaveLength(2)
})
