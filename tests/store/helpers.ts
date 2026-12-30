import type { Frame } from '../../src/core/board/schema'
import { addFrame } from '../../src/store/actions'
import { resetRunner } from '../../src/store/runner'
import { emptyState, findFrame, useApp } from '../../src/store/state'
import { frame } from '../core/board/helpers'

export const frameOf = (id: string, parts: Partial<Frame> = {}) => frame(id, null, { code: 'draw([1, 1])', ...parts })

/** An empty board with these frames. The last one is selected. */
export function startWith(...frames: Frame[]) {
  resetRunner()
  useApp.setState(emptyState(), true)
  frames.forEach(addFrame)
}

export const frameNow = (id: string) => findFrame(useApp.getState(), id)
