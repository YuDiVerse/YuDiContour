import { expect, type Page } from '@playwright/test'
import { FAR, placeOf, RADIUS, RING } from '../src/trial/directions'

type Point = readonly [number, number]

/** A hand that presses, moves and lets go. */
export interface Hand {
  /** Does what opens the ring at this point. The button or finger stays down. */
  hold: (at: Point) => Promise<void>
  /** Takes what is at this point. */
  take: (at: Point) => Promise<void>
  move: (to: Point) => Promise<void>
  letGo: () => Promise<void>
  tap: (at: Point) => Promise<void>
}

export class Trial {
  readonly page: Page
  readonly hand: Hand
  constructor(page: Page, hand: Hand) {
    this.page = page
    this.hand = hand
  }

  get desk() { return this.page.getByTestId('desk') }
  get done() { return this.page.getByText(/^Done: /) }

  async open() {
    await this.page.goto('/trial')
    await expect(this.page.locator('[data-sign]').first()).toBeAttached()
  }

  async start(task: number, way: 'Ring and dragging' | 'Only typing' | 'Both together' | 'MathLive') {
    await this.page.getByRole('button', { name: `Task ${task}, ${way}:` }).click()
    await this.desk.scrollIntoViewIfNeeded()
  }

  /** The middle of a sign, or of an empty place, by its number in the order of reading. */
  async at(kind: 'sign' | 'empty', index = 0): Promise<Point> {
    const box = (await this.page.locator(`[data-sign=${kind}]`).nth(index).boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2]
  }

  /** Two directions in one go, without a look at the ring. From a free place, so the tool works at the cursor. */
  async mark(group: string, entry?: string, from?: Point) {
    const box = (await this.desk.boundingBox())!
    const start = from ?? [box.x + 0.6 * box.width, box.y + box.height - 110]
    const first = RING.findIndex(({ name }) => name === group)
    const [right, down] = placeOf(first, RING.length)
    await this.hand.hold(start)
    if (!entry) await this.hand.move([start[0] + 0.7 * right, start[1] + 0.7 * down])
    else {
      const second = RING[first]
      if (!('entries' in second)) throw new Error(`${group} has no ring`)
      const scale = (FAR - 10) / RADIUS
      const next: Point = [start[0] + scale * right, start[1] + scale * down]
      await this.hand.move(next)
      const [x, y] = placeOf(second.entries.findIndex(({ name }) => name === entry), second.entries.length)
      await this.hand.move([next[0] + 0.6 * x, next[1] + 0.6 * y])
    }
    await this.hand.letGo()
    await expect(this.page.getByRole('menu')).toBeHidden()
  }

  async drag(from: Point, to: Point) {
    await this.hand.take(from)
    await this.hand.move([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - 20])
    await this.hand.move(to)
    // One more step, because the formula makes room with the first one
    await this.hand.move([to[0] + 1, to[1]])
    await this.hand.letGo()
    await expect(this.page.getByTestId('carried')).toBeHidden()
  }

  /** The same on an empty place, which opens the ring at once. */
  async fill(group: string, entry: string, index = 0) { await this.mark(group, entry, await this.at('empty', index)) }
}

/** All five, with the ring and by dragging. `lift`: how far above the finger the piece is. */
export const WITH_RING: ((trial: Trial, lift: number) => Promise<void>)[] = [
  async trial => {
    await trial.mark('Letters', 'x')
    await trial.mark('Powers', 'Squared')
    await trial.mark('Signs', 'Plus')
    await trial.mark('0 to 4', '1')
  },
  async (trial, lift) => {
    const free = async (): Promise<Point> => {
      const box = (await trial.desk.boundingBox())!
      return [box.x + 0.5 * box.width, box.y + Math.min(0.8 * box.height + lift, box.height - 10)]
    }
    const above = ([x, y]: Point): Point => [x, y + lift]
    // a + bx = y. The y goes aside, then bx to the right, a behind it, and y to the left
    await trial.drag(await trial.at('sign', 5), await free())
    // The plus takes its whole term
    await trial.drag(await trial.at('sign', 1), above(await trial.at('empty')))
    // a = bx
    const [x, y] = await trial.at('sign', 3)
    await trial.drag(await trial.at('sign', 0), above([x + 40, y]))
    const piece = (await trial.page.locator('[data-loose] button').first().boundingBox())!
    await trial.drag([piece.x + piece.width / 2, piece.y + piece.height / 2], above(await trial.at('empty')))
  },
  async trial => {
    await trial.mark('Signs', 'Fraction')
    await trial.mark('Powers', 'Square root')
    await trial.mark('Letters', 'a')
    await trial.mark('Powers', 'Squared')
    await trial.mark('Signs', 'Plus')
    await trial.mark('Letters', 'b')
    await trial.mark('Powers', 'Squared')
    await trial.fill('0 to 4', '2')
  },
  async trial => {
    await trial.mark('Sums, tables', 'Integral with limits')
    await trial.mark('0 to 4', '0')
    await trial.fill('0 to 4', '1')
    await trial.fill('Signs', 'Fraction')
    await trial.mark('Letters', 'x')
    await trial.mark('Powers', 'Squared')
    await trial.fill('Letters', 'x')
    await trial.mark('Signs', 'Plus')
    await trial.mark('0 to 4', '1')
  },
  async trial => {
    await trial.mark('Sums, tables', 'Matrix, 2 by 2')
    for (const [name, sign] of [['cos'], ['sin', 'Minus'], ['sin'], ['cos']]) {
      if (sign) await trial.fill('Signs', sign)
      if (sign) await trial.mark('Functions', name)
      else await trial.fill('Functions', name)
      await trial.mark('Letters', 'Theta')
    }
  },
]
