import * as z from 'zod/mini'
import { applyCommand } from '../board/commands'
import type { Content } from '../board/content'
import { formulasOf } from '../board/coordinates'
import { DEFAULT_BOARD_VIEW, newBoard } from '../board/create'
import { hasWork } from '../board/inputs'
import { LIMITS } from '../board/limits'
import { boxOf, viewOfBoxes } from '../board/place'
import type { Board, Frame } from '../board/schema'
import { hideKeys } from '../board/secrets'
import { applyTool, type ToolContext } from './apply'
import { refOf } from './boardText'
import { SCHEMAS, type ToolRequest } from './definitions'
import { GROUP_TITLES } from './drawingText'

/**
 * What an app outside of the browser can do with the boards of an account, over the MCP server. One request changes
 * several frames, because each one is a new version of the board. The parts are those of the assistant.
 */

const say = (text: string) => z.describe(text)
const boardId = z.string().check(z.minLength(1), z.maxLength(300), say('The board: the value of "board" in list_boards, or a link to it'))
const boardName = (what: string) => z.string().check(z.minLength(1), z.maxLength(LIMITS.nameLength), say(what))
const search = (what: string) => z.string().check(z.maxLength(100), say(what))
const some = <T extends z.core.SomeType>(item: T, what: string) => z.optional(z.array(item).check(z.maxLength(LIMITS.frames), say(what)))

export const CLIENT_INPUTS = {
  list_boards: z.strictObject({ search: z.optional(search('Only boards with these words in their name')) }),
  read_board: z.strictObject({ board: boardId, frame: SCHEMAS.read_board.shape.frame }),
  create_board: z.strictObject({
    name: boardName('A short name that says what the board is about'),
    frames: z.array(SCHEMAS.add_frame).check(z.maxLength(LIMITS.frames), say('The frames with their code, in this order. A frame can be inside an earlier one, which "inside" gives by its name')),
  }),
  change_board: z.strictObject({
    board: boardId,
    version: z.int().check(z.minimum(1), say('The value of "version" when you read the board. If the user changed the board since then, nothing happens and you read it again')),
    name: z.optional(boardName('A new name for the board')),
    change_frames: some(SCHEMAS.change_frame, 'Changes the name, the place, the base vectors, the coordinates or the kind of frames. What you leave out stays'),
    set_code: some(SCHEMAS.set_code, 'Replaces the code of frames'),
    set_sliders: some(SCHEMAS.set_sliders, 'Replaces the sliders of frames'),
    add_frames: some(SCHEMAS.add_frame, 'Adds frames with their code. Free places for them are found'),
  }),
  list_drawing_functions: z.strictObject({ group: z.optional(z.enum(GROUP_TITLES).check(say('Only the functions of this group. Leave it out to get all of them'))) }),
  find_example: z.strictObject({
    search: z.optional(search('Words such as "eigenvector" or "surface". Without them you get the list of all examples')),
    name: z.optional(search('The "name" of one example from the list, to get its frames with their code')),
  }),
}
export type ClientInputs = { [N in keyof typeof CLIENT_INPUTS]: z.infer<(typeof CLIENT_INPUTS)[N]> }
export type ChangeInput = Omit<ClientInputs['change_board'], 'board' | 'version'>

/** The board as we guess that it is seen. Nobody has it open here. */
const AREA = { width: 1280, height: 760 }

export type Changed = { ok: true; content: Content; frames: { frame: string; name: string }[] } | { ok: false; message: string }

/** `frames`: the new ones and the different ones. Their code never ran, so it waits for the user as code from a stranger does. */
function finish(before: Content, board: Board, changedIds: ReadonlySet<string>): Changed {
  // The formulas of an own mapping are code too
  const codeOf = (frame: Frame) => frame.code + formulasOf(frame.coordinates)
  const old = new Map(before.board.frames.map(frame => [frame.id, codeOf(frame)]))
  const waits = new Set(board.frames.filter(frame => hasWork(frame) && old.get(frame.id) !== codeOf(frame)).map(({ id }) => id))
  return {
    ok: true,
    content: { board, finished: before.finished.filter(id => !waits.has(id)), foreign: [...new Set([...before.foreign, ...waits])] },
    frames: board.frames.filter(({ id }) => changedIds.has(id)).map(({ id, name }) => ({ frame: refOf(board.frames, id), name: hideKeys(name ?? '') })),
  }
}

/** All of the changes, or none of them and the reason. */
export function changeContent(content: Content, { name, change_frames: frames = [], set_code: codes = [], set_sliders: sliders = [], add_frames: added = [] }: ChangeInput, newId: ToolContext['newId']): Changed {
  let { board } = content
  const changedIds = new Set<string>()
  if (name !== undefined) {
    const result = applyCommand(board, { type: 'changeSettings', changes: { name } })
    if (!result.ok) return result
    board = result.board
  }
  const requests = [
    ...frames.map(input => ({ name: 'change_frame', input }) as const),
    ...codes.map(input => ({ name: 'set_code', input }) as const),
    ...sliders.map(input => ({ name: 'set_sliders', input }) as const),
    ...added.map(input => ({ name: 'add_frame', input }) as const),
  ] satisfies ToolRequest[]
  for (const request of requests) {
    const applied = applyTool(board, request, { newId, view: board.view, area: AREA })
    if (!applied.ok) {
      const which = request.name === 'add_frame' ? `the new frame "${request.input.name}"` : `frame "${request.input.frame}"`
      return { ok: false, message: `Nothing was saved, because of ${which}: ${applied.text}` }
    }
    board = applied.board
    if (applied.changedId !== undefined) changedIds.add(applied.changedId)
  }
  return finish(content, board, changedIds)
}

export function makeContent({ name, frames }: ClientInputs['create_board'], newId: ToolContext['newId']): Changed {
  const empty: Content = { board: newBoard(newId(), name), finished: [], foreign: [] }
  const made = changeContent(empty, { name, add_frames: frames }, newId)
  if (!made.ok) return made
  const { board } = made.content
  const outer = board.frames.filter(({ parentId }) => parentId === null).map(boxOf)
  return { ...made, content: { ...made.content, board: { ...board, view: viewOfBoxes(outer, AREA, DEFAULT_BOARD_VIEW.zoom) ?? board.view } } }
}
