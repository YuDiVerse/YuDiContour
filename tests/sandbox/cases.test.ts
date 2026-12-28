import { beforeAll, describe, expect, it } from 'vitest'
import { axesOf, CASES, MOST_ROUNDS, problemsOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import { startPython } from './python'

/** The cases of `docs/speed.md` with the real Python: the breaks and the rounds. `npm run bench` measures the times. */
let session: Session
beforeAll(async () => { ({ session } = await startPython()) }, 60_000)

describe.each([['full quality', false], ['while a slider moves', true]] as const)('%s', (_, draft) => {
  it.each(CASES.map(one => [one.name, one] as const))('%s', (_name, one) => {
    const { scene, warnings, error, rounds } = session.run({ id: 1, frame: 'case', code: one.code, sliders: {}, axes: axesOf(one.view), view: one.view, draft, coordinates: one.coordinates })
    expect(error).toBeNull()
    expect(problemsOf(one, scene, warnings)).toEqual([])
    expect(rounds).toBeLessThanOrEqual(MOST_ROUNDS)
  })
})
