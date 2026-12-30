import { expect, it } from 'vitest'
import { eased, whenEased } from '../../../src/core/board/ease'
import { EASES } from '../../../src/core/board/timeline'

it.each(EASES)('knows when a change with %s is how far', ease => {
  for (const end of [0, 1]) expect(whenEased(end, ease)).toBeCloseTo(end, 15)
  for (let far = 0; far <= 1; far += 0.05) expect(eased(whenEased(far, ease), ease)).toBeCloseTo(far, 12)
})
