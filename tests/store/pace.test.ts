import { describe, expect, it } from 'vitest'
import { untilNextDay, waitFor } from '../../src/store/pace'

const MINUTE = 60_000

/** Ten minutes and more, in which a change comes when `next` says so. Returns the times of the saves. */
function work(next: (now: number) => number, hides: (now: number) => boolean = () => false, minutes = 10) {
  const saves: number[] = []
  let [firstAt, lastAt]: [number | null, number] = [null, 0]
  let change = 0
  for (let now = 0; now < minutes * MINUTE; now += 100) {
    if (now >= change) {
      firstAt ??= now
      lastAt = now
      change = now + next(now)
    }
    if (firstAt !== null && waitFor({ now, firstAt, lastAt, sent: saves.slice(-40), isHidden: hides(now) }) === 0) {
      saves.push(now)
      firstAt = null
    }
  }
  return saves
}

/** The largest number of saves within ten minutes. */
const busiest = (saves: number[]) => Math.max(...saves.map(from => saves.filter(at => at >= from && at < from + 10 * MINUTE).length))

describe('the pace of the saves', () => {
  it('waits for a pause of five seconds', () => {
    expect(waitFor({ now: 1000, firstAt: 1000, lastAt: 1000, sent: [], isHidden: false })).toBe(5000)
    expect(waitFor({ now: 4000, firstAt: 1000, lastAt: 3000, sent: [], isHidden: false })).toBe(4000)
  })

  it('does not wait for a pause that never comes', () => {
    const saves = work(() => 100)
    expect(saves[0]).toBe(30_000)
    expect(saves).toHaveLength(19)
  })

  it('sends at once when the page is hidden', () => {
    expect(waitFor({ now: 1000, firstAt: 900, lastAt: 1000, sent: [500], isHidden: true })).toBe(0)
  })

  it.each([
    ['a change each second', () => 1000, undefined],
    ['a change every 6 seconds, which is just longer than the pause', () => 6000, undefined],
    ['a change every 20 seconds', () => 20_000, undefined],
    ['going to another tab after every change', () => 2000, () => true],
    ['another tab for every second minute', () => 700, (now: number) => Math.floor(now / MINUTE) % 2 === 0],
  ])('needs at most 40 saves in any ten minutes, also with %s', (_, next, hides) => {
    const saves = work(next, hides, 35)
    expect(saves.length).toBeGreaterThan(60)
    expect(busiest(saves)).toBeLessThanOrEqual(40)
  })
})

describe('after the limit of a day', () => {
  const at = (time: string) => Date.parse(`2027-03-04T${time}Z`)

  it('waits until midnight UTC, and not everybody asks in the same second', () => {
    expect(untilNextDay(at('23:30:00'), 0)).toBe(31 * MINUTE)
    expect(untilNextDay(at('23:30:00'), 1)).toBe(41 * MINUTE)
  })

  it('tries at least about every hour, because the clock here can be wrong', () => {
    expect(untilNextDay(at('00:00:00'), 0)).toBe(61 * MINUTE)
    expect(untilNextDay(at('12:00:00'), 1)).toBe(71 * MINUTE)
  })
})
