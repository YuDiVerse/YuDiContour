import type { Range } from './evaluate'

/** This many values are enough to know what is usual. */
const SAMPLE = 4000
/** The part of the values at each end that can be far away, as at a pole. */
const RARE = 0.04
/** All values count when their range is at most this many times the usual one. */
const MOST = 3

/**
 * From the smallest to the largest of every third number and so on: `values[first]`,
 * `values[first + stride]`. When a few of them are far away from the rest, as beside a pole, they do not
 * count, because a picture for them would show nothing else. Null when there are no values.
 */
export function usualRange(values: ArrayLike<number>, first = 0, stride = 1): Range | null {
  const count = Math.ceil((values.length - first) / stride)
  if (!(count > 0)) return null
  let [least, most] = [Infinity, -Infinity]
  const step = Math.ceil(count / SAMPLE)
  const some = new Float64Array(Math.ceil(count / step))
  for (let index = 0; index < count; index++) {
    const value = values[first + index * stride]
    if (value < least) least = value
    if (value > most) most = value
    if (index % step === 0) some[index / step] = value
  }
  some.sort()
  const [low, high] = [some[Math.floor(RARE * (some.length - 1))], some[Math.ceil((1 - RARE) * (some.length - 1))]]
  return most - least <= MOST * (high - low) || high === low ? [least, most] : [low, high]
}
