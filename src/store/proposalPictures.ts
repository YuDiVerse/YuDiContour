import type { Frame } from '../core/board/schema'
import { PROPOSAL_SIZE, type Proposal } from './assistant'
import { currentBoard, useApp } from './state'

/** Pictures of a proposal, and of the board as it is now, drawn like the board itself. */

export async function drawProposed(proposal: Proposal, frame: Frame, which: 'now' | 'proposed'): Promise<Blob> {
  const { makeFramePicture } = await import('../export/picture')
  const { scenes } = useApp.getState()
  if (which === 'now') return makeFramePicture(currentBoard(), frame, PROPOSAL_SIZE, scenes)
  const proposed = Object.entries(proposal.runs).flatMap(([id, { scene }]) => (scene ? [[id, scene] as const] : []))
  return makeFramePicture(proposal.board, frame, PROPOSAL_SIZE, { ...scenes, ...Object.fromEntries(proposed) })
}
