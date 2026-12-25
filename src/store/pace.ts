/** When the next save goes to the server. Every save costs a request and two rows, and the board is safe in the browser already. */

/** After the last change. */
const PAUSE_MS = 5000
/** While one change follows the other, for example when a slider plays. */
const PATIENCE_MS = 30_000
/** Between two saves. */
const DISTANCE_MS = 20_000
/** At most so many saves in so much time, whatever happens. */
const WINDOW_MS = 10 * 60_000
export const MOST_SAVES = 40

export interface Pace {
  now: number
  /** The first and the last change that the server does not have. */
  firstAt: number
  lastAt: number
  /** When the last saves were sent, the oldest first. */
  sent: readonly number[]
  /** The user went to another tab or closes this one, so this can be the last chance. */
  isHidden: boolean
}

const HOUR_MS = 3600_000
const DAY_MS = 24 * HOUR_MS
/**
 * Milliseconds until the server may work again, after it has reached its limit for a day. That is midnight UTC. The
 * clock here can be wrong, so there is a try every hour. `luck`: from 0 to 1, so that not everybody asks at once.
 */
export const untilNextDay = (now: number, luck: number) => Math.min(DAY_MS - now % DAY_MS, HOUR_MS) + 60_000 + luck * 10 * 60_000

/** Milliseconds from now until the next save. */
export function waitFor({ now, firstAt, lastAt, sent, isHidden }: Pace): number {
  const calm = isHidden ? now : Math.max(Math.min(lastAt + PAUSE_MS, firstAt + PATIENCE_MS), (sent.at(-1) ?? -Infinity) + DISTANCE_MS)
  const room = sent.length < MOST_SAVES ? now : sent[sent.length - MOST_SAVES] + WINDOW_MS
  return Math.max(0, calm - now, room - now)
}
