import type { Block } from '../text/blocks'

/**
 * Formulas that are painted once and then copied while the board moves. Filling the outlines of 200 formulas takes longer than
 * a picture may take, and copying them from one sheet does not. All of them lie on whole pixels, so a copy looks the same.
 *
 * A formula gets its place on the sheet when two pictures after each other had it in the same size and colour. In a zoom
 * the size is another one each time. Then the nearest size on the sheet is stretched, and as soon as the board is still,
 * every formula is drawn sharp again.
 *
 * In an animation the colour can be another one each time too. Then the sheet has it in steps that nobody can see.
 */

/** Pixels of the screen. */
const SHEET = 2048
/** The outlines of a letter can go beyond its room, by this part of the size. */
const MARGIN = 0.25

/** How much smaller and larger than on the sheet a formula may be while it moves, before it gets a new place there. */
const [LEAST_STRETCH, MOST_STRETCH] = [0.4, 1.3]
/** While something moves, new places may take this long in one picture. The rest follows in the next ones. */
const TIME_MS = 3
/** A colour that changes is on the sheet in steps of this size, for red, green and blue from 0 to 255. */
const COLOUR_STEP = 8

/** `#rrggbb` and `#rrggbbaa` with the nearest step of each colour. */
const nearColour = (colour: string) =>
  colour.replace(/[\da-f]{2}/gi, two => Math.min(255, COLOUR_STEP * Math.round(parseInt(two, 16) / COLOUR_STEP)).toString(16).padStart(2, '0'))

interface Wish { block: Block; look: string; size: number; colour: string; pixel: number; /** It does not wait for a second picture. */ isUrgent?: true }
interface Cell { size: number; left: number; top: number; width: number; height: number; /** From the left end of the base line to the corner of the cell. */ toCorner: readonly [number, number] }

export class Stamps {
  private readonly sheet = document.createElement('canvas')
  private readonly ids = new WeakMap<Block, number>()
  private lastId = 0
  private readonly cells = new Map<string, Cell>()
  /** The cells of one formula in one colour, in all sizes. */
  private readonly byLook = new Map<string, Cell[]>()
  private isStill = true
  private wishes = new Map<string, Wish>()
  private wishesBefore: ReadonlyMap<string, Wish> = new Map()
  /** The formulas with their colours in this picture and in the one before. */
  private looks = new Set<string>()
  private looksBefore: ReadonlySet<string> = new Set()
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
    this.byLook.clear()
    this.at = { left: 0, top: 0, row: 0 }
    this.sheet.width = 0
  }

  /** Before each picture. The sheet only changes here, because changing it between two copies makes the browser copy all of it. */
  begin(isStill = true): void {
    this.isStill = isStill
    const again = [...this.wishes].filter(([key, { isUrgent }]) => (isUrgent || this.wishesBefore.has(key)) && !this.cells.has(key))
    // When most of the sheet is from before, it starts anew. Otherwise what has no room is drawn as it is
    if (again.length > 0 && !this.add(again) && this.used.size < this.cells.size / 2) {
      this.clear()
      this.add(again)
    }
    this.wishesBefore = this.wishes
    this.wishes = new Map()
    this.looksBefore = this.looks
    this.looks = new Set()
    this.used.clear()
  }

  /** False when there was no room for all of them. */
  private add(wishes: readonly [string, Wish][]): boolean {
    if (this.sheet.width === 0 || this.cells.size === 0) Object.assign(this.sheet, { width: SHEET, height: SHEET })
    const ctx = this.sheet.getContext('2d')
    if (!ctx) return true
    let hasRoom = true
    const end = this.isStill ? Infinity : performance.now() + TIME_MS
    for (const [key, { block, look, size, colour, pixel }] of wishes) {
      if (performance.now() > end) break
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
      const cell: Cell = { size, left, top, width, height, toCorner: [-margin, -above] }
      this.cells.set(key, cell)
      const others = this.byLook.get(look)
      if (others) others.push(cell)
      else this.byLook.set(look, [cell])
    }
    return hasRoom
  }

  /**
   * Copies the formula to the origin of `ctx`, which has to lie on a whole pixel, or is turned. False when it is not on the
   * sheet, and then it has to be drawn. A turned copy is not quite sharp, so there is none when the board is still.
   */
  draw(ctx: CanvasRenderingContext2D, block: Block, size: number, exact: string, pixel: number, isTurned = false): boolean {
    if (isTurned && this.isStill) return false
    let id = this.ids.get(block)
    if (!id) this.ids.set(block, id = ++this.lastId)
    this.looks.add(`${id} ${pixel} ${exact}`)
    const colour = this.isStill || this.looksBefore.has(`${id} ${pixel} ${exact}`) ? exact : nearColour(exact)
    const look = `${id} ${pixel} ${colour}`
    const wish = (painted: number, isUrgent?: true) => {
      const key = `${look} ${painted}`
      if (!this.cells.has(key)) this.wishes.set(key, { block, look, size: painted, colour, pixel, ...(isUrgent && { isUrgent }) })
    }
    const key = `${look} ${size}`
    let cell = this.cells.get(key)
    if (!cell) {
      wish(size)
      // What is large fills the sheet, and few of them have room on the screen
      if (this.isStill || (block.width * size) / pixel > SHEET / 4) return false
      const stretchOf = (one: Cell) => Math.abs(Math.log(size / one.size))
      for (const one of this.byLook.get(look) ?? []) if (!cell || stretchOf(one) < stretchOf(cell)) cell = one
      if (!cell || size / cell.size < LEAST_STRETCH || size / cell.size > MOST_STRETCH) wish(2 ** (Math.ceil(2 * Math.log2(size)) / 2), true)
      if (!cell) return false
    }
    this.used.add(`${look} ${cell.size}`)
    const { left, top, width, height, toCorner: [x, y] } = cell
    const long = (pixel * size) / cell.size
    ctx.drawImage(this.sheet, left, top, width, height, x * long, y * long, width * long, height * long)
    return true
  }
}
