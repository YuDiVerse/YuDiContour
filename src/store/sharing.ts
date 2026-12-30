import type { Visibility } from '../cloud/api'
import { markOf, packContent } from '../core/board/content'
import { withoutSource } from '../core/board/file'
import type { Board } from '../core/board/schema'
import { joinParts } from '../core/board/parts'
import { CARD_SIZE, joinShare, LARGEST_IMAGE, LARGEST_SHARED_DATA, type Subject } from '../core/board/shareFile'
import { packScenes } from '../core/board/snapshot'
import { loadSync, recordOf } from './cloud'
import { chosenMoment } from './playing'
import type { Drawn } from './runner'
import { saveNow } from './session'
import { currentBoard, useApp } from './state'
import { tablesOf } from './tables'

/** Shares the open board: a copy of it as it is now, with what its code has drawn. Later changes stay private. */

/** What others get. The board of the account has another id, and nobody has to know it. The same goes for the names of its data and of the columns. */
function forOthers({ data, ...board }: Board, trialId: string | null, hasData: boolean): Board {
  const frames = board.frames.filter(({ id }) => id !== trialId)
  return withoutSource({ ...board, ...(hasData && data && { data }), id: 'shared', frames })
}

/** Changes with everything that others would see. */
export const markForOthers = (board: Board, trialId: string | null, hasData: boolean) => markOf(forOthers(board, trialId, hasData))

/** All tables of a board, for `ShareFile`. */
async function dataFor(board: Board) {
  if (!board.data) return null
  const tables = await tablesOf(board)
  const parts = board.data.map(({ hash, name }) => {
    const bytes = tables.get(hash)
    if (!bytes) throw new Error(`The data “${name}” could not be loaded, so nothing was shared. Try again, or share the board without its data.`)
    return bytes
  })
  const joined = joinParts(parts)
  if (joined.length > LARGEST_SHARED_DATA) throw new Error(`The data of a shared board can have ${LARGEST_SHARED_DATA / 1024 ** 2} MB when it is compressed, and this has ${(joined.length / 1024 ** 2).toFixed(1)}. Share the board without its data, or with fewer rows.`)
  return joined
}

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

/** `hasData`: others get the tables of the board too, and can copy them. The user is asked for it. */
export async function shareOpenBoard({ hasData, ...text }: { visibility: Visibility; about: string; subject: Subject; hasData: boolean }): Promise<void> {
  await saveNow()
  const { id } = currentBoard()
  const sync = await loadSync()
  // It was made before there was an account
  if (!recordOf(id)) await sync.addToAccount([id])

  const { makeCards, makePreview, scenesForVisitors } = await import('../export/picture')
  const { history, trialId } = useApp.getState()
  const board = forOthers(history.board, trialId, hasData)
  const data = await dataFor(board)
  const drawn = await scenesForVisitors(board.frames)
  const moment = chosenMoment()
  const ofBoard = ({ scenes, films }: Drawn) => Object.fromEntries(board.frames.filter(({ id }) => scenes[id])
    .map(({ id }) => {
      const film = films[id]
      return [id, film ? { scene: film.scene, timeline: film.timeline, ...(moment !== null && { moment }) } : scenes[id]]
    }))
  // Those of the screen are shorter
  const scenes = await packScenes(ofBoard(drawn)) ?? await packScenes(ofBoard(useApp.getState()))
  if (!scenes && board.frames.some(({ id }) => drawn.films[id])) throw new Error('The animation of this board is too large for a shared one. Use fewer steps, fewer points or less of change(), and run it again.')
  if (!scenes) throw new Error('This board draws too much for a shared one. Draw fewer points and run it again.')
  let cards = await makeCards()
  // Safari makes PNG in place of WebP, and that can be too large
  if (cards && Math.max(cards.light.size, cards.dark.size) > LARGEST_IMAGE) cards = await makeCards('jpeg')
  const card = await makePreview(CARD_SIZE)
  if (!cards || !card) throw new Error('The board is empty. Add a frame first.')
  if (currentBoard().frames !== history.board.frames) throw new Error('The board changed while it was being shared. Stop a slider that plays, and try again.')

  const file = joinShare({ content: await packContent({ board, finished: [], foreign: [] }), scenes, light: await bytesOf(cards.light), dark: await bytesOf(cards.dark), card: await bytesOf(card), data })
  await sync.share(id, { ...text, mark: await markOf(board) }, file)
}
