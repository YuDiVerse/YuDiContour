import type { Command } from '../core/board/commands'
import { newId } from '../core/board/create'
import { usesData } from '../core/board/inputs'
import { placedNewFrame } from '../core/board/place'
import type { TableAbout } from '../core/board/schema'
import { DATASETS } from '../core/data/datasets'
import { frameWithStart, starterFor, type Start } from '../core/data/starter'
import { readKept, type Table } from '../core/data/table'
import { addCommands, notify, runByUser, select } from './actions'
import { freeSize, toFree } from './area'
import { showFrame } from './looking'
import { currentBoard, useApp } from './state'
import { requestRun } from './runner'
import { addTable, bringBack, tablesOf, textOf } from './tables'
import { mayChange } from './ui'

/** Adds data to the open board, and draws the first picture of it. */

/** False when the board does not take it, and then the user has been told. */
function add(name: string, start: Start | null, commands: Command[]): boolean {
  const { frames, view } = currentBoard()
  const frame = start && frameWithStart(placedNewFrame(frames, toFree(view), freeSize(), { id: newId(), mode: '2d' }), name, start)
  if (!addCommands([...commands, ...frame ? [{ type: 'addFrames' as const, frames: [frame] }] : []])) return false
  if (frame) {
    select(frame.id)
    runByUser(frame.id)
    showFrame(frame.id)
  }
  return true
}

/** Why a table cannot have this name. Null: it can. */
export const problemOfName = (name: string): string | null =>
  name.trim() === '' ? 'Give it a name' : DATASETS.some(one => one.name === name.trim()) ? 'The app has data with this name. Choose another one' : null

/** Puts a new table on the board, in place of one with the same name. Throws when it cannot be done. */
export async function addData(name: string, table: Table, isDrawn: boolean): Promise<boolean> {
  // Else the table would be in this browser without a board
  if (!mayChange()) return false
  const about = await addTable(name.trim(), table)
  if (!about) throw new Error('This table is too large for a board. Leave out columns that you do not need.')
  const board = currentBoard()
  await tablesOf(board)
  if (board.data?.some(({ hash }) => hash === about.hash)) {
    await bringBack(board, about.hash)
    const { runs } = useApp.getState()
    for (const frame of board.frames) if (usesData(frame) && runs[frame.id]?.status === 'failed') requestRun(frame.id)
  }
  return add(about.name, isDrawn ? starterFor(about.name, table) : null, [{ type: 'putData', table: about }])
}

/** A new frame for a table that is on the board. Throws when its data cannot be had. */
export async function drawData({ name, hash, columns }: TableAbout): Promise<boolean> {
  const answer = await textOf(hash)
  if ('why' in answer) throw new Error(`The data “${name}” is not here. ${answer.why}`)
  const table = readKept(answer.text, columns)
  if (!table) throw new Error(`The data “${name}” is damaged. Add it again.`)
  return add(name, starterFor(name, table), [])
}

/** A new frame for data that everybody has. */
export const drawDataset = (name: string): boolean => {
  const { title, start } = DATASETS.find(one => one.name === name)!
  return add(title, start, [])
}

export async function removeData(name: string): Promise<void> {
  await tablesOf(currentBoard())
  if (!addCommands([{ type: 'removeData', name }])) return
  notify({ key: 'change', kind: 'info', text: `The data “${name}” is not on the board any more. Undo brings it back.` })
}
