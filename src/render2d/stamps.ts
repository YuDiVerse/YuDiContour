import type { Block } from '../text/blocks'

/**
 * Formulas that are painted once and then copied while the board moves. Filling the outlines of 200 formulas takes longer than
 * a picture may take, and copying them from one sheet does not. All of them lie on whole pixels, so a copy looks the same.
 *
 * A formula gets its place on the sheet when two pictures after each other had it in the same size and colour. In a zoom
 * the size can be another one each time, and then a copy would be of no use.
 */

/** Pixels of the screen. */
const SHEET = 2048
/** The outlines of a letter can go beyond its room, by this part of the size. */
const MARGIN = 0.25

interface Wish { block: Block; size: number; colour: string; pixel: number }
interface Cell { left: number; top: number; width: number; height: number; /** From the left end of the base line to the corner of the cell. */ toCorner: readonly [number, number] }

export class Stamps {
  private readonly sheet = document.createElement('canvas')
  private readonly ids = new WeakMap<Block, number>()
  private lastId = 0
  private readonly cells = new Map<string, Cell>()
  private wishes = new Map<string, Wish>()
  private wishesBefore: ReadonlyMap<string, Wish> = new Map()
  /** How many different cells the last picture had. */
  private readonly used = new Set<string>()
  /** The next free place: in rows from the top. */
  private at = { left: 0, top: 0, row: 0 }

  constructor() {
    // The graphics card can lose the sheet
    this.sheet.addEventListener('contextlost', this.clear)
  }

  readonly clear = () => {
    this.cells.clear()
    this.at = { left: 0, top: 0, row: 0 }
    this.sheet.width = 0
  }

  /** Before each picture. The sheet only changes here, because changing it between two copies makes the browser copy all of it. */
  begin(): void {
    const again = [...this.wishes].filter(([key]) => this.wishesBefore.has(key) && !this.cells.has(key))
    // When most of the sheet is from before, it starts anew. Otherwise what has no room is drawn as it is
    if (again.length > 0 && !this.add(again) && this.used.size < this.cells.size / 2) {
      this.clear()
      this.add(again)
    }
    this.wishesBefore = this.wishes
    this.wishes = new Map()
    this.used.clear()
  }

  /** False when there was no room for all of them. */
  private add(wishes: readonly [string, Wish][]): boolean {
    if (this.sheet.width === 0 || this.cells.size === 0) Object.assign(this.sheet, { width: SHEET, height: SHEET })
    const ctx = this.sheet.getContext('2d')
    if (!ctx) return true
    let hasRoom = true
    for (const [key, { block, size, colour, pixel }] of wishes) {
      const margin = Math.ceil((MARGIN * size) / pixel) + 1
      const above = Math.ceil((block.ascent * size) / pixel) + margin
      const [width, height] = [Math.ceil((block.width * size) / pixel) + 2 * margin, above + Math.ceil((block.descent * size) / pixel) + margin]
      if (this.at.left + width > SHEET) this.at = { left: 0, top: this.at.top + this.at.row, row: 0 }
      const { left, top, row } = this.at
      if (width > SHEET || top + height > SHEET) {
        hasRoom = false
        continue
      }
      this.at = { left: left + width, top, row: Math.max(row, height) }
      ctx.setTransform(1 / pixel, 0, 0, 1 / pixel, left + margin, top + above)
      block.draw(ctx, size, colour)
      this.cells.set(key, { left, top, width, height, toCorner: [-margin, -above] })
    }
    return hasRoom
  }

  /** Copies the formula to the origin of `ctx`, which has to lie on a whole pixel. False when it is not on the sheet, and then it has to be drawn. */
  draw(ctx: CanvasRenderingContext2D, block: Block, size: number, colour: string, pixel: number): boolean {
    let id = this.ids.get(block)
    if (!id) this.ids.set(block, id = ++this.lastId)
    const key = `${id} ${size} ${pixel} ${colour}`
    const cell = this.cells.get(key)
    if (!cell) {
      this.wishes.set(key, { block, size, colour, pixel })
      return false
    }
    this.used.add(key)
    const { left, top, width, height, toCorner: [x, y] } = cell
    ctx.drawImage(this.sheet, left, top, width, height, x * pixel, y * pixel, width * pixel, height * pixel)
    return true
  }
}
