import * as THREE from 'three'
import { dot, type Vec3 } from '../core/math/vec'
import type { Colours } from '../render2d/colours'
import { Stamps } from '../render2d/stamps'
import { drawText, type PlacedText } from '../render2d/texts'
import type { Block } from '../text/blocks'
import { textAgain, textCore, textMaterial } from './materials'
import { ORDER } from './objects'

/**
 * The texts of a space. Each one is painted once on a sheet that they share, and the graphics card copies it from there. So a
 * text is as sharp as on the board, and a surface in front of it hides it. A new sheet is only made for new texts.
 *
 * The size of a text changes with every move of the camera. While something moves, the graphics card makes the text on the sheet
 * larger or smaller, and as soon as everything is still, a new sheet has each one in its own size.
 *
 * A text is painted from far to near and then again after the glass, because its smooth border lets something of what is
 * behind shine through, and the glass behind it comes later.
 */

/** Free pixels around each text on the sheet. With smaller copies of the sheet the neighbours would come nearer. */
const [EDGE, EDGE_WITH_COPIES] = [2, 6]
const [SHEET_WIDTH, MOST_HEIGHT] = [2048, 4096]
/** The largest text on the sheet. What is larger is stretched. */
const LARGEST = 256
/** Anchor, offset, half of the size, direction of the turn, how much nearer, right, up, place on the sheet. */
const PARTS = [['anchor', 3], ['offset', 2], ['half_', 2], ['turn', 2], ['nearer', 1], ['right', 3], ['up_', 3], ['place', 4]] as const
const NUMBERS = PARTS.reduce((sum, [, size]) => sum + size, 0)
/** A text lies this far in front of its point, in parts of its height. Otherwise a surface through the point would cut it. */
const IN_FRONT = 1

type ThemeColours = Pick<Colours, 'text' | 'panel' | 'border'>

const ids = new WeakMap<Block, number>()
let lastId = 0
function idOf(block: Block): number {
  let id = ids.get(block)
  if (!id) ids.set(block, id = ++lastId)
  return id
}

/** The next larger step of a size, for a text in a plane, which is never as large on the screen as on the sheet. */
const stepOf = (size: number) => 2 ** (Math.ceil(2 * Math.log2(size)) / 2)
/** While something moves, a text may be this much larger than on the sheet. Smaller is always possible, because the sheet has smaller copies. */
const MOST_STRETCH = 1.3
/** A new sheet in a move has the texts this much larger, so that the next one is not needed soon. */
const AHEAD = 1.5

interface Cell { left: number; top: number; width: number; height: number; /** How much smaller it is than wanted, because the sheet has too little room. */ part: number }
interface Painted { text: PlacedText; key: string; look: string; /** The size on the sheet. */ painted: number; /** Pixels of the sheet for one of the page. Texts of different sizes can share a cell, so each has its own. */ scale: number }

export class SpaceTexts {
  readonly objects: THREE.Object3D[]
  private readonly geometry = new THREE.InstancedBufferGeometry()
  private readonly canvas = document.createElement('canvas')
  private texture: THREE.CanvasTexture | null = null
  private cells = new Map<string, Cell>()
  /** The largest size on the sheet of all texts with the same look. */
  private sizes = new Map<string, number>()
  private hasCopies = false
  /** The signs of formulas that change. */
  private readonly stamps = new Stamps()
  private data: Float32Array<ArrayBuffer> = new Float32Array()

  constructor() {
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    this.geometry.setIndex([0, 1, 2, 2, 1, 3])
    this.objects = ([[textMaterial, ORDER.texts], [textCore, ORDER.texts + 0.1], [textAgain, ORDER.textsAgain]] as const).map(([material, order]) => {
      const mesh = new THREE.Mesh(this.geometry, material)
      mesh.frustumCulled = false
      mesh.renderOrder = order
      mesh.matrixAutoUpdate = false
      mesh.onBeforeRender = () => {
        material.uniforms.sheet.value = this.texture
        material.uniformsNeedUpdate = true
      }
      return mesh
    })
  }

  /** True when the picture has to be drawn again. `back` points to the viewer. */
  update(texts: readonly PlacedText[], back: Vec3, colours: ThemeColours, { pixelRatio, isStill, hasGlass }: { pixelRatio: number; isStill: boolean; hasGlass: boolean }): boolean {
    this.objects[2].visible = hasGlass
    const theme = `${colours.text} ${colours.panel} ${colours.border}`
    const looks = texts.map(({ block, object: { color, background, border, opacity } }) => [idOf(block), pixelRatio, color, background, border, opacity, theme].join())
    const paintedAs = (sizeOf: (text: PlacedText, look: string) => number) => texts.map((text, index): Painted => {
      const painted = Math.min(LARGEST, sizeOf(text, looks[index]))
      return { text, scale: (painted / text.size) * pixelRatio, key: `${painted.toFixed(2)},${looks[index]}`, look: looks[index], painted }
    })
    const exact = ({ size, inSpace }: PlacedText) => (inSpace!.plane ? stepOf(size) : size)
    // A size on the sheet that is good enough while something moves
    const near = (text: PlacedText, look: string) => {
      const known = this.sizes.get(look)
      return known && text.size <= MOST_STRETCH * known ? known : exact(text)
    }
    let wanted = paintedAs(isStill ? exact : near)
    // Texts that change their size need smaller copies of the sheet, but not those for which the next picture has a new one anyway
    const hasCopies = texts.some(({ inSpace, block }) => inSpace!.isScaled && !block.isPassing)
    const isNew = wanted.some(({ key }) => !this.cells.has(key)) || hasCopies !== this.hasCopies
    if (isNew) {
      if (!isStill) wanted = paintedAs(text => (text.inSpace!.isScaled && !text.block.isPassing ? stepOf(AHEAD * text.size) : text.size))
      this.stamps.begin(isStill)
      this.paint(wanted, colours, hasCopies)
    }
    const depth = ({ text: { inSpace } }: Painted) => dot(inSpace!.plane?.middle ?? inSpace!.anchor, back)
    const data = this.numbersOf([...wanted].sort((a, b) => depth(a) - depth(b)))
    if (!isNew && data.length === this.data.length && data.every((value, index) => value === this.data[index])) return false
    this.write(data)
    return true
  }

  private paint(wanted: readonly Painted[], colours: ThemeColours, hasCopies: boolean) {
    // A changing formula needs a new picture each time, and a new sheet for it would take longer than an empty one
    let isKept = this.texture !== null && hasCopies === this.hasCopies
    this.hasCopies = hasCopies
    const edge = hasCopies ? EDGE_WITH_COPIES : EDGE
    const byKey = new Map(wanted.map(one => [one.key, one]))
    this.sizes = new Map()
    for (const { look, painted } of wanted) this.sizes.set(look, Math.max(painted, this.sizes.get(look) ?? 0))
    for (let shrink = 1; ; shrink /= 2) {
      const sized = [...byKey].map(([key, { text: { block, size, padding, whole }, scale }]) => {
        // What stands out of the text needs room too, or it lies on the next one. The free space around the text has some
        const [width, height] = whole.map((length, axis) => length + 2 * Math.max(0, size * (block.reach?.()[axis] ?? 0) - padding[axis]))
        // A line can be longer than the sheet is wide
        const part = Math.min(shrink, (SHEET_WIDTH - 2 * edge) / (width * scale))
        const pixels = (length: number) => Math.ceil(length * scale * part - 1e-6) + 2 * edge
        return { key, part, width: pixels(width), height: pixels(height) }
      })
      this.cells = new Map()
      let [left, top, row] = [0, 0, 0]
      // Texts of the same height beside each other leave the fewest gaps
      for (const { key, part, width, height } of sized.sort((a, b) => b.height - a.height)) {
        if (left + width > SHEET_WIDTH) [left, top, row] = [0, top + row, 0]
        this.cells.set(key, { left, top, width, height, part })
        left += width
        row = Math.max(row, height)
      }
      const height = 2 ** Math.ceil(Math.log2(Math.max(64, top + row)))
      if (height > MOST_HEIGHT && shrink > 1 / 64) continue
      const [wide, high] = [SHEET_WIDTH, Math.min(MOST_HEIGHT, height)]
      isKept &&= this.canvas.width === wide && this.canvas.height === high
      if (!isKept) Object.assign(this.canvas, { width: wide, height: high })
      break
    }
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    ctx.resetTransform()
    if (isKept) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    for (const [key, { left, top, width, height, part }] of this.cells) {
      const { text, scale: wanted } = byKey.get(key)!
      const scale = wanted * part
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      drawText(ctx, { ...text, turn: 0 }, [(left + width / 2) / scale, (top + height / 2) / scale], colours, 1 / scale, text.block.isPassing && this.stamps)
    }
    if (this.texture && isKept) {
      this.texture.needsUpdate = true
      return
    }
    this.texture?.dispose()
    this.texture = new THREE.CanvasTexture(this.canvas)
    Object.assign(this.texture, {
      flipY: false, premultiplyAlpha: true, colorSpace: THREE.NoColorSpace, generateMipmaps: hasCopies, anisotropy: hasCopies ? 8 : 1,
      minFilter: hasCopies ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter,
    })
  }

  private numbersOf(wanted: readonly Painted[]): Float32Array<ArrayBuffer> {
    const data = new Float32Array(NUMBERS * wanted.length)
    const { width: sheetWidth, height: sheetHeight } = this.canvas
    wanted.forEach(({ text: { inSpace, offset, whole, turn, size }, key, scale: wanted }, index) => {
      const { left, top, width, height, part } = this.cells.get(key)!
      const scale = wanted * part
      const { anchor, plane } = inSpace!
      // The free pixels around the text are a part of what is copied
      const [wide, high] = [width / scale, height / scale]
      const grown = (vector: Vec3 | undefined, by: number) => (vector ?? [0, 0, 0]).map(value => value * by)
      data.set([
        ...(plane?.middle ?? anchor), ...(plane ? [0, 0] : offset!), wide / 2, high / 2, Math.cos(turn), Math.sin(turn), IN_FRONT * size,
        ...grown(plane?.right, wide / whole[0]), ...grown(plane?.up, high / whole[1]),
        left / sheetWidth, top / sheetHeight, (left + width) / sheetWidth, (top + height) / sheetHeight,
      ], NUMBERS * index)
    })
    return data
  }

  private write(data: Float32Array<ArrayBuffer>) {
    // Three.js never draws more copies than its first picture had, until it forgets the geometry. Formulas come one after the other
    if (data.length > this.data.length) this.geometry.dispose()
    this.data = data
    const buffer = new THREE.InstancedInterleavedBuffer(data, NUMBERS)
    let at = 0
    for (const [name, size] of PARTS) {
      this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, at))
      at += size
    }
    this.geometry.instanceCount = data.length / NUMBERS
  }

  free() {
    this.objects.forEach(object => object.removeFromParent())
    this.geometry.dispose()
    this.texture?.dispose()
  }
}
