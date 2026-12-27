import * as THREE from 'three'
import { dot, type Vec3 } from '../core/math/vec'
import type { Colours } from '../render2d/colours'
import { drawText, type PlacedText } from '../render2d/texts'
import type { Block } from '../text/blocks'
import { textAgain, textCore, textMaterial } from './materials'
import { ORDER } from './objects'

/**
 * The texts of a space. Each one is painted once on a sheet that they share, and the graphics card copies it from there. So a
 * text is as sharp as on the board, and a surface in front of it hides it. A new sheet is only made for new texts.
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

/** The next larger step of a size that changes with the camera, so that not every picture needs a new sheet. */
const stepOf = (size: number) => 2 ** (Math.ceil(2 * Math.log2(size)) / 2)

interface Cell { left: number; top: number; width: number; height: number; /** How much smaller it is than wanted, because the sheet has too little room. */ part: number }
interface Painted { text: PlacedText; key: string; /** Pixels of the sheet for one of the page. Texts of different sizes can share a cell, so each has its own. */ scale: number }

export class SpaceTexts {
  readonly objects: THREE.Object3D[]
  private readonly geometry = new THREE.InstancedBufferGeometry()
  private readonly canvas = document.createElement('canvas')
  private texture: THREE.CanvasTexture | null = null
  private cells = new Map<string, Cell>()
  private hasCopies = false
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
  update(texts: readonly PlacedText[], back: Vec3, colours: ThemeColours, pixelRatio: number, hasGlass: boolean): boolean {
    this.objects[2].visible = hasGlass
    const theme = `${colours.text} ${colours.panel} ${colours.border}`
    const wanted = texts.map((text): Painted => {
      const { block, size, inSpace, object: { color, background, border, opacity } } = text
      const painted = Math.min(LARGEST, inSpace!.isScaled ? stepOf(size) : size)
      return { text, scale: (painted / size) * pixelRatio, key: [idOf(block), painted.toFixed(2), pixelRatio, color, background, border, opacity, theme].join() }
    })
    const hasCopies = texts.some(({ inSpace }) => inSpace!.plane)
    const isNew = wanted.some(({ key }) => !this.cells.has(key)) || hasCopies !== this.hasCopies
    if (isNew) this.paint(wanted, colours, hasCopies)
    const depth = ({ text: { inSpace } }: Painted) => dot(inSpace!.plane?.middle ?? inSpace!.anchor, back)
    const data = this.numbersOf([...wanted].sort((a, b) => depth(a) - depth(b)))
    if (!isNew && data.length === this.data.length && data.every((value, index) => value === this.data[index])) return false
    this.write(data)
    return true
  }

  private paint(wanted: readonly Painted[], colours: ThemeColours, hasCopies: boolean) {
    this.hasCopies = hasCopies
    const edge = hasCopies ? EDGE_WITH_COPIES : EDGE
    const byKey = new Map(wanted.map(one => [one.key, one]))
    for (let shrink = 1; ; shrink /= 2) {
      const sized = [...byKey].map(([key, { text: { whole: [width, height] }, scale }]) => {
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
      Object.assign(this.canvas, { width: SHEET_WIDTH, height: Math.min(MOST_HEIGHT, height) })
      break
    }
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return
    for (const [key, { left, top, width, height, part }] of this.cells) {
      const { text, scale: wanted } = byKey.get(key)!
      const scale = wanted * part
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      drawText(ctx, { ...text, turn: 0 }, [(left + width / 2) / scale, (top + height / 2) / scale], colours, 1 / scale)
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
