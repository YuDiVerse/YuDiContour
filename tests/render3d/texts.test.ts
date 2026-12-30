import type { InstancedBufferGeometry, Mesh } from 'three'
import { expect, it } from 'vitest'
import type { Vec3 } from '../../src/core/math/vec'
import type { PlacedText } from '../../src/render2d/texts'
import { SpaceTexts } from '../../src/render3d/texts'
import { wordsBlock } from '../../src/text/blocks'

const COLOURS = { text: '#000000', panel: '#ffffff', border: '#888888' }
const BACK: Vec3 = [0, 0, 1]
const STILL = { pixelRatio: 1, isStill: true, hasGlass: false }
const block = wordsBlock({ text: 'text' }, Infinity, 'left')
const textAt = (anchor: Vec3, more: Partial<PlacedText> = {}): PlacedText => ({
  object: { type: 'text', text: 'text', position: anchor }, block, size: 16, zoom: 1, distance: 0, middle: [0, 0], whole: [40, 20], padding: [0, 0], turn: 0,
  box: { min: [0, 0], max: [40, 20] }, inSpace: { anchor, isScaled: false }, offset: [10, 5], ...more,
})
const geometryOf = (texts: SpaceTexts) => (texts.objects[0] as Mesh).geometry as InstancedBufferGeometry
const heights = (texts: SpaceTexts) => {
  const anchors = geometryOf(texts).getAttribute('anchor')
  return Array.from({ length: geometryOf(texts).instanceCount }, (_, index) => anchors.getZ(index))
}

it('paints the texts from far to near, and only again when something changed', () => {
  const texts = new SpaceTexts()
  const all = [textAt([0, 0, 2]), textAt([0, 0, -1]), textAt([0, 0, 1])]
  expect(texts.update(all, BACK, COLOURS, STILL)).toBe(true)
  expect(heights(texts)).toEqual([-1, 1, 2])
  expect(texts.update(all, BACK, COLOURS, STILL)).toBe(false)
  expect(texts.update(all, [0, 0, -1], COLOURS, STILL)).toBe(true)
  expect(heights(texts)).toEqual([2, 1, -1])
  expect(texts.update([], BACK, COLOURS, STILL)).toBe(true)
  expect(heights(texts)).toEqual([])
  texts.free()
})

it('makes Three.js forget how many texts there were when more come, because it draws no more than the first time', () => {
  const texts = new SpaceTexts()
  let forgot = 0
  geometryOf(texts).addEventListener('dispose', () => { forgot++ })
  const forgotten = [1, 2, 2, 1, 3].map(count => {
    const before = forgot
    texts.update(Array.from({ length: count }, (_, index) => textAt([0, 0, index])), BACK, COLOURS, STILL)
    return forgot > before
  })
  expect(forgotten).toEqual([true, true, false, false, true])
  texts.free()
})

it('has one place on the sheet for the same text, and one for each size and colour', () => {
  const texts = new SpaceTexts()
  const cells = (all: PlacedText[]) => {
    texts.update(all, BACK, COLOURS, STILL)
    const places = geometryOf(texts).getAttribute('place')
    return new Set(all.map((_, index) => `${places.getX(index)} ${places.getY(index)}`)).size
  }
  expect(cells([textAt([0, 0, 0]), textAt([1, 0, 0])])).toBe(1)
  expect(cells([textAt([0, 0, 0]), textAt([1, 0, 0], { size: 20 }), textAt([2, 0, 0], { object: { type: 'text', text: 'text', color: '#ff0000' } })])).toBe(3)
  texts.free()
})

it('has room on the sheet for what stands out of a text, so that it is not cut off', () => {
  const texts = new SpaceTexts()
  const pixels = (reach: [number, number], padding: [number, number]) => {
    texts.update([textAt([0, 0, 0], { block: { ...block, reach: () => reach }, padding })], BACK, COLOURS, STILL)
    const [place, half] = ['place', 'half_'].map(name => geometryOf(texts).getAttribute(name))
    const { height } = (texts as unknown as { canvas: HTMLCanvasElement }).canvas
    const found = [(place.getZ(0) - place.getX(0)) * 2048, (place.getW(0) - place.getY(0)) * height].map(Math.round)
    // The text on the screen is as much larger, so it keeps its size and its middle
    expect([2 * half.getX(0), 2 * half.getY(0)]).toEqual(found)
    return found
  }
  // The text has 40 by 20 pixels at the size 16, with 2 free ones around it
  expect(pixels([0, 0], [0, 0])).toEqual([44, 24])
  expect(pixels([0.25, 0.75], [0, 0])).toEqual([52, 48])
  expect(pixels([0.25, 0.75], [10, 4])).toEqual([44, 40])
  texts.free()
})

it('makes no new sheet for a text that changes its size a little while something moves, and a sharp one when all is still', () => {
  const texts = new SpaceTexts()
  const sheetFor = (size: number, isStill: boolean) => {
    texts.update([textAt([0, 0, 0], { size, whole: [2.5 * size, 1.25 * size], inSpace: { anchor: [0, 0, 0], isScaled: true } })], BACK, COLOURS, { ...STILL, isStill })
    const place = geometryOf(texts).getAttribute('place')
    // How many pixels of the sheet it has
    return Math.round((place.getZ(0) - place.getX(0)) * 2048) - 12
  }
  expect(sheetFor(16, true)).toBe(40)
  for (const size of [17, 20, 12, 3]) expect(sheetFor(size, false)).toBe(40)
  // Much larger than on the sheet it would be blurred, and the next sheet has room for more
  const larger = sheetFor(32, false)
  expect(larger).toBeGreaterThan(2.5 * 32)
  expect(sheetFor(48, false)).toBe(larger)
  expect(sheetFor(48, true)).toBe(120)
  texts.free()
})

it('paints texts once more after glass', () => {
  const texts = new SpaceTexts()
  texts.update([textAt([0, 0, 0])], BACK, COLOURS, STILL)
  expect(texts.objects.map(({ visible }) => visible)).toEqual([true, true, false])
  texts.update([textAt([0, 0, 0])], BACK, COLOURS, { ...STILL, hasGlass: true })
  expect(texts.objects[2].visible).toBe(true)
  texts.free()
})

it('draws a text in its size, also when others share its place on the sheet', () => {
  const texts = new SpaceTexts()
  // The text has 40 by 20 pixels at the size 16
  const sized = (size: number, isScaled: boolean) => textAt([size, 0, 0], { size, whole: [2.5 * size, 1.25 * size], inSpace: { anchor: [size, 0, 0], isScaled } })
  let isStill = true
  const widths = (...all: PlacedText[]) => {
    texts.update(all, BACK, COLOURS, { pixelRatio: 2, isStill, hasGlass: false })
    const [half, anchor] = ['half_', 'anchor'].map(name => geometryOf(texts).getAttribute(name))
    return all.map(({ size }) => 2 * half.getX(all.findIndex((_, index) => anchor.getX(index) === size)))
  }
  const expectWidths = (found: number[], sizes: number[]) => found.forEach((width, index) => {
    // With up to three free pixels at each end
    expect(width).toBeGreaterThanOrEqual(2.5 * sizes[index])
    expect(width).toBeLessThan(2.5 * sizes[index] + 12)
  })
  expectWidths(widths(sized(17, true), sized(22, true)), [17, 22])
  // The camera comes nearer, and the picture on the sheet stays
  isStill = false
  expectWidths(widths(sized(18, true), sized(21, true)), [18, 21])
  isStill = true
  expectWidths(widths(sized(300, false), sized(400, false)), [300, 400])
  // Longer than the sheet is wide
  expectWidths(widths(textAt([1000, 0, 0], { size: 1000, whole: [2500, 20] })), [1000])
  texts.free()
})
