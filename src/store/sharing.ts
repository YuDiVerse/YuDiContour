import type { Visibility } from '../cloud/api'
import { markOf, packContent } from '../core/board/content'
import { withoutSource } from '../core/board/file'
import type { Board } from '../core/board/schema'
import { CARD_SIZE, joinShare, LARGEST_IMAGE, type Subject } from '../core/board/shareFile'
import { packScenes } from '../core/board/snapshot'
import { loadSync, recordOf } from './cloud'
import { saveNow } from './session'
import { currentBoard, useApp } from './state'

/** Shares the open board: a copy of it as it is now, with what its code has drawn. Later changes stay private. */

/** What others get. The board of the account has another id, and nobody has to know it. */
function forOthers(board: Board, trialId: string | null): Board {
  const frames = board.frames.filter(({ id }) => id !== trialId)
  return withoutSource({ ...board, id: 'shared', frames })
}

/** Changes with everything that others would see. */
export const markForOthers = (board: Board, trialId: string | null) => markOf(forOthers(board, trialId))

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

export async function shareOpenBoard(text: { visibility: Visibility; about: string; subject: Subject }): Promise<void> {
  await saveNow()
  const { id } = currentBoard()
  const sync = await loadSync()
  // It was made before there was an account
  if (!recordOf(id)) await sync.addToAccount([id])

  const { makeCards, makePreview, scenesForVisitors } = await import('../export/picture')
  const { history, trialId } = useApp.getState()
  const board = forOthers(history.board, trialId)
  const drawn = await scenesForVisitors(board.frames)
  const ofBoard = (scenes: typeof drawn) => Object.fromEntries(board.frames.filter(frame => scenes[frame.id]).map(frame => [frame.id, scenes[frame.id]]))
  // Those of the screen are shorter
  const scenes = await packScenes(ofBoard(drawn)) ?? await packScenes(ofBoard(useApp.getState().scenes))
  if (!scenes) throw new Error('This board draws too much for a shared one. Others see it before any code runs, so it can have 200,000 points and surfaces with a million. Draw fewer points and run it again.')
  let cards = await makeCards()
  // Safari makes PNG in place of WebP, and that can be too large
  if (cards && Math.max(cards.light.size, cards.dark.size) > LARGEST_IMAGE) cards = await makeCards('jpeg')
  const card = await makePreview(CARD_SIZE)
  if (!cards || !card) throw new Error('The board is empty. Add a frame first.')
  if (currentBoard().frames !== history.board.frames) throw new Error('The board changed while it was being shared. Stop a slider that plays, and try again.')

  const file = joinShare({ content: await packContent({ board, finished: [], foreign: [] }), scenes, light: await bytesOf(cards.light), dark: await bytesOf(cards.dark), card: await bytesOf(card) })
  await sync.share(id, { ...text, mark: await markOf(board) }, file)
}
