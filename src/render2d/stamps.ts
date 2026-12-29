import type { Block } from '../text/blocks'

/**
 * Formulas that are painted once and then copied while the board moves. Filling the outlines of 200 formulas takes longer than
 * a picture may take, and copying them from one sheet does not. All of them lie on whole pixels, so a copy looks the same.
 *
 * A formula gets its place on the sheet when two pictures after each other had it in the same size and colour. In a zoom
 * the size is another one each time. Then the nearest size on the sheet is stretched, and as soon as the board is still,
 * every formula is drawn sharp again.
 *
 * In an animation the colour can be another one each time too. Then a copy stays in use while nobody can see the difference,
 * and also for the few pictures until the next one is painted.
 */

/** Pixels of the screen. */
const SHEET = 2048
/** The outlines of a letter can go beyond its room, by this part of the size. */
const MARGIN = 0.25

/** How much smaller and larger than on the sheet a formula may be while it moves, before it gets a new place there. */
const [LEAST_STRETCH, MOST_STRETCH] = [0.4, 1.3]
/** While something moves, new places may take this long in one picture. The rest follows in the next ones. */
const TIME_MS = 3
/** So much may red, green, blue and the opacity of a copy differ from a colour that changes, from 0 to 255. */
const COLOUR_STEP = 8

/** The largest difference between two colours `#rrggbb` or `#rrggbbaa`, in one of their parts. */
function differenceOf(a: string, b: string) {
  let most = 0
  for (const at of [1, 3, 5, 7]) most = Math.max(most, Math.abs(parseInt(a.slice(at, at + 2) || 'ff', 16) - parseInt(b.slice(at, at + 2) || 'ff', 16)))
  return most
}

interface Wish { block: Block; /** The formula at one size of a pixel, in every colour. */ place: string; look: string; size: number; colour: string; pixel: number; /** It does not wait for a second picture. */ isUrgent?: true }
interface Cell { size: number; left: number; top: number; width: number; height: number; /** From the left end of the base line to the corner of the cell. */ toCorner: readonly [number, number] }

export class Stamps {
  private readonly sheet = document.createElement('canvas')
  private readonly ids = new WeakMap<Block, number>()
  private lastId = 0
  private readonly cells = new Map<string, Cell>()
  /** The cells of one formula in one colour, in all sizes. */
  private readonly byLook = new Map<string, Cell[]>()
  /** The colours that a formula has on the sheet. */
  private readonly colours = new Map<string, string[]>()
  /** Whether every formula is drawn sharp. */
  isStill = true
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
    this.byLook.clear()
    this.colours.clear()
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
    this.used.clear()
  }

  /** False when there was no room for all of them. */
  private add(wishes: readonly [string, Wish][]): boolean {
    if (this.sheet.width === 0 || this.cells.size === 0) Object.assign(this.sheet, { width: SHEET, height: SHEET })
    const ctx = this.sheet.getContext('2d')
    if (!ctx) return true
    let hasRoom = true
    const end = this.isStill ? Infinity : performance.now() + TIME_MS
    for (const [key, { block, place, look, size, colour, pixel }] of wishes) {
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
      else {
        this.byLook.set(look, [cell])
        this.colours.set(place, [...(this.colours.get(place) ?? []), colour])
      }
    }
    return hasRoom
  }

  /** The nearest colour on the sheet. One that is a little too far is good enough until the next one is painted. */
  private nearColour(place: string, exact: string): { colour: string; isFar: boolean } {
    let [colour, least] = [exact, 2 * COLOUR_STEP + 1]
    for (const one of this.colours.get(place) ?? []) {
      const difference = differenceOf(one, exact)
      if (difference < least) [colour, least] = [one, difference]
    }
    return { colour, isFar: least > COLOUR_STEP }
  }

  /**
   * Copies the formula to the origin of `ctx`, which has to lie on a whole pixel, or is turned. False when it is not on the
   * sheet, and then it has to be drawn. A turned copy is not quite sharp, so there is none when the board is still.
   */
  draw(ctx: CanvasRenderingContext2D, block: Block, size: number, exact: string, pixel: number, isTurned = false): boolean {
    const copy = isTurned && this.isStill ? null : this.copyOf(block, size, exact, pixel)
    copy?.(ctx)
    return copy !== null
  }

  /** What draws the copy, or null when it is not on the sheet. */
  copyOf(block: Block, size: number, exact: string, pixel: number): ((ctx: CanvasRenderingContext2D) => void) | null {
    let id = this.ids.get(block)
    if (!id) this.ids.set(block, id = ++this.lastId)
    const place = `${id} ${pixel}`
    const { colour, isFar } = this.isStill ? { colour: exact, isFar: false } : this.nearColour(place, exact)
    const look = `${place} ${colour}`
    const wish = (painted: number, isUrgent?: true, wished = colour) => {
      const key = `${place} ${wished} ${painted}`
      if (!this.cells.has(key)) this.wishes.set(key, { block, place, look: `${place} ${wished}`, size: painted, colour: wished, pixel, ...(isUrgent && { isUrgent }) })
    }
    const key = `${look} ${size}`
    let cell = this.cells.get(key)
    // What is large fills the sheet, and few of them have room on the screen
    const isLarge = (block.width * size) / pixel > SHEET / 4
    if (isFar && !isLarge) wish(size, true, exact)
    if (!cell) {
      wish(size)
      if (this.isStill || isLarge) return null
      const stretchOf = (one: Cell) => Math.abs(Math.log(size / one.size))
      for (const one of this.byLook.get(look) ?? []) if (!cell || stretchOf(one) < stretchOf(cell)) cell = one
      if (!cell || size / cell.size < LEAST_STRETCH || size / cell.size > MOST_STRETCH) wish(2 ** (Math.ceil(2 * Math.log2(size)) / 2), true)
      if (!cell) return null
    }
    this.used.add(`${look} ${cell.size}`)
    const { left, top, width, height, toCorner: [x, y] } = cell
    const long = (pixel * size) / cell.size
    return ctx => { ctx.drawImage(this.sheet, left, top, width, height, x * long, y * long, width * long, height * long) }
  }
}
