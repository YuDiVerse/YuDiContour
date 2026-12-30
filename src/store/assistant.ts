import { create } from 'zustand'
import { INSTRUCTIONS } from '../ai/instructions'
import { costOf } from '../ai/prices'
import { adapterFor, ProviderProblem, type ProblemKind, type ToolCall, type ToolResult, type Turn, type Usage } from '../ai/provider'
import type { Command } from '../core/board/commands'
import { newFrame, newId } from '../core/board/create'
import { executeAll, startHistory } from '../core/board/history'
import { hasSameInputs } from '../core/board/inputs'
import { layoutOfFrame } from '../core/board/layout'
import type { Film } from '../core/board/film'
import type { Scene } from '../core/board/scene'
import type { Board, Frame } from '../core/board/schema'
import { hideKeys } from '../core/board/secrets'
import { listObjects, nameOfFrame, type Description } from '../core/code/describe'
import { applyTool, type ToolContext } from '../core/tools/apply'
import { asData, describeBoard, findByRef, refOf, type FrameFacts } from '../core/tools/boardText'
import { readRequest, TOOLS, type ToolRequest } from '../core/tools/definitions'
import { drawingText } from '../core/tools/drawingText'
import type { Size } from '../core/math/camera'
import type { RunResult } from '../runtime/python'
import { keepCommands, select } from './actions'
import { freeSize, toFree } from './area'
import { showFrame } from './looking'
import { currentAccess, knownKeys } from './providers'
import { runApart } from './runner'
import { seenInPicture } from './seen'
import { useSignedIn } from './signedIn'
import { useApp, type AppState } from './state'
import { isAnotherBoard } from './wishes'

/**
 * The conversation with an AI model about the open board. The model changes a copy of the board, which runs in the sandbox like all
 * other code. The board itself changes only when the user keeps the proposal. All of this is gone when the page closes.
 */

/** How often the model can use tools for one question. Each round costs the user money. */
const ROUNDS = 5
/** Of what a run says, for the model. */
const MOST_OBJECTS = 30
const MOST_PRINTED = 4_000

/** What a frame of a proposal did when it ran. */
/** `film`: what its animation does with the frame itself, which its last picture has too. */
export interface ProposedRun { scene: Scene | null; film?: Film; facts: FrameFacts }

export interface Proposal {
  /** The board that the model saw. A frame that the proposal changes is as it was before the first of these changes. */
  base: Board
  /** With the changes. */
  board: Board
  commands: readonly Command[]
  /** New or different frames, in the order in which the model changed them. */
  changedIds: readonly string[]
  runs: Readonly<Record<string, ProposedRun>>
}

export type Entry = { id: number } & (
  | { type: 'question' | 'answer' | 'step' | 'note'; text: string }
  | { type: 'problem'; kind: ProblemKind; detail: string | null; seconds: number | null })
type NewEntry = Entry extends infer E ? E extends Entry ? Omit<E, 'id'> : never : never

interface Assistant {
  entries: readonly Entry[]
  /** `running`: Python tries what the model wrote. */
  status: 'idle' | 'thinking' | 'running'
  proposal: Proposal | null
  /** The last question has no answer yet, because something went wrong. */
  canRetry: boolean
  usage: Usage
  /** In dollars. Null: the price of a model is not known. */
  cost: number | null
}

const NOTHING: Assistant = { entries: [], status: 'idle', proposal: null, canRetry: false, usage: { input: 0, cached: 0, kept: 0, output: 0 }, cost: 0 }

export const useAssistant = create<Assistant>(() => NOTHING)
const { getState, setState } = useAssistant

/** What the provider gets. It only grows, because parts of it are signed together with everything before them. */
let turns: Turn[] = []
/** The board as the model saw it last, so that it is only sent again when it is different. */
let seenBoard = ''
/** The same as a board, without a proposal. The user can go on with the board while the model works. */
let boardAsked: Board | null = null
/** What became of the last proposal. */
let news = ''
let stopping: AbortController | null = null
let lastId = 0

const add = (entry: NewEntry) => setState(({ entries }) => ({ entries: [...entries, { ...entry, id: ++lastId }] }))

/** Adds to the answer at the end, or starts one. */
function write(text: string): void {
  const { entries } = getState()
  const last = entries.at(-1)
  if (last?.type === 'answer') setState({ entries: [...entries.slice(0, -1), { ...last, text: last.text + text }] })
  else if (text.trim() !== '') add({ type: 'answer', text })
}

// What the model sees

/** Before anything is cut or becomes JSON. */
const hide = (text: string) => hideKeys(text, knownKeys())
const printedText = (output: string) => hide(output).slice(0, MOST_PRINTED)

const inWords = ({ title, detail }: Description) => (detail ? `${title} (${detail})` : title)
const showsOf = (scene: Scene, frame: Frame) => {
  const objects = listObjects(scene, frame.code, frame).map(one => hide(inWords(one)))
  return objects.length > MOST_OBJECTS ? [...objects.slice(0, MOST_OBJECTS), `and ${objects.length - MOST_OBJECTS} more`] : objects
}
const errorText = ({ message, line }: { message: string; line: number | null }) => hide(line === null ? message : `Line ${line}: ${message}`)

function factsNow({ scenes, drawnBy, runs, foreignIds }: AppState, frame: Frame): FrameFacts {
  const { id, code } = frame
  const run = runs[id]
  return {
    ...(scenes[id] && drawnBy[id] === code && { shows: showsOf(scenes[id], frame) }),
    ...(run?.status === 'failed' && { error: errorText(run.error) }),
    ...(run?.status === 'stopped' && { error: run.message }),
    ...(run?.status === 'done' && { warnings: run.warnings.map(hide) }),
    ...((run?.status === 'done' || run?.status === 'failed') && run.output && { printed: printedText(run.output) }),
    ...(foreignIds.has(id) && { waitsForUser: true }),
  }
}

function factsOf(result: RunResult, frame: Frame): FrameFacts {
  if (result.type === 'stopped') return { error: result.message }
  const { scene, error, warnings, output } = result
  return {
    ...(error ? { error: errorText(error) } : { shows: showsOf(scene, frame) }),
    warnings: warnings.map(hide), ...(output && { printed: printedText(output) }),
  }
}

/** The facts of all frames, where a proposal comes before what is on the board. */
const factsFor = ({ board, runs }: Pick<Proposal, 'board' | 'runs'>) =>
  Object.fromEntries(board.frames.map(frame => [frame.id, runs[frame.id]?.facts ?? factsNow(useApp.getState(), frame)]))

// The proposal

/** The board without what an open form tries out. */
function boardNow(): Board {
  const { trialId, history: { board } } = useApp.getState()
  return trialId === null ? board : { ...board, frames: board.frames.filter(({ id }) => id !== trialId) }
}

function freshProposal(): Proposal {
  const board = boardNow()
  return { base: boardAsked ?? board, board, commands: [], changedIds: [], runs: {} }
}

/** The user can have worked on the board since then. Null: the proposal does not fit to it any more. */
function rebased(proposal: Proposal): Proposal | null {
  const board = boardNow()
  const result = executeAll(startHistory(board), proposal.commands)
  if (!result.ok) return null
  // The model sees the other frames as they are now. Of those that it changed, it only sees its own work
  const old = new Map(proposal.base.frames.filter(({ id }) => proposal.changedIds.includes(id)).map(frame => [frame.id, frame]))
  return { ...proposal, base: { ...board, frames: board.frames.map(frame => old.get(frame.id) ?? frame) }, board: result.history.board }
}

/** The names of the frames that the user changed after the model saw them, so that keeping the proposal would take something back. */
export function changedSince({ base, changedIds }: Proposal, board: Board): string[] {
  const work = ({ code, parameters, name, mode, origin, basis, coordinates }: Frame) => JSON.stringify([code, parameters, name, mode, origin, basis, coordinates])
  const now = new Map(board.frames.map(frame => [frame.id, frame]))
  return base.frames.filter(frame => changedIds.includes(frame.id) && (!now.has(frame.id) || work(now.get(frame.id)!) !== work(frame))).map(nameOfFrame)
}

/** The frame that has a place of its own on the board. */
export function outerFrame(frames: readonly Frame[], frame: Frame): Frame {
  const parent = frames.find(({ id }) => id === frame.parentId)
  return parent ? outerFrame(frames, parent) : frame
}

export const PROPOSAL_SIZE: Size = { width: 840, height: 560 }

async function run(frames: readonly Frame[], frame: Frame, signal: AbortSignal): Promise<ProposedRun> {
  const viewIn = (all: readonly Frame[], outer: Frame) => seenInPicture(layoutOfFrame(all, outer, PROPOSAL_SIZE), all).get(frame.id)
  const alone = { ...frame, parentId: null }
  // One that lies outside of the picture is seen as if it was alone
  const view = viewIn(frames, outerFrame(frames, frame)) ?? viewIn([alone], alone)!
  const result = await runApart(frame, view, signal)
  const isGood = result.type === 'result' && !result.error
  return { scene: isGood ? result.scene : null, ...(isGood && result.film && { film: result.film }), facts: factsOf(result, frame) }
}

// The tools

const HIDDEN_CODE = 'This code is from somebody else, and the user has not run it yet. So it does not run here either. The user can look at it and press Run.'
/** Such as "Added “Sine”". */
const STEPS: Partial<Record<ToolRequest['name'], string>> = { add_frame: 'Added', change_frame: 'Changed', set_code: 'Wrote the code of', set_sliders: 'Set the sliders of' }

const calculation = (code: string): Frame => newFrame({ id: 'calculation', parentId: null, mode: '2d', origin: [0, 0, 0], bounds: { x: -6, y: -4, width: 12, height: 8 }, code })

/** Carries out the calls of one answer in their order. Each frame that changed runs once, after the last change. */
async function carryOut(calls: readonly ToolCall[], signal: AbortSignal): Promise<ToolResult[]> {
  const results: ToolResult[] = []
  /** By frame: the result that tells about its run. `isInside`: the call was about a frame around it. */
  const toRun = new Map<string, { result: ToolResult; isInside: boolean }>()
  for (const { id, name, input } of calls) {
    if (signal.aborted) throw new ProviderProblem('stopped')
    const result: ToolResult = { id, name, text: '', isError: false }
    results.push(result)
    const read = readRequest(name, input)
    if (input === undefined || !read.ok) {
      Object.assign(result, { isError: true, text: input === undefined ? 'The input was no complete JSON, so nothing happened. Send it again, or in smaller parts.' : !read.ok && read.message })
      continue
    }
    const { request } = read
    if (request.name === 'calculate') {
      add({ type: 'step', text: 'Calculated with Python' })
      const { facts } = await run([], calculation(request.input.code), signal)
      result.isError = facts.error !== undefined
      result.text = asData('result', { ...(facts.error && { error: facts.error }), printed: facts.printed ?? 'Nothing. Use print() for what you want to know' })
      continue
    }
    if (request.name === 'read_functions') {
      add({ type: 'step', text: `Read about the functions for ${request.input.group.toLowerCase()}` })
      result.text = drawingText(request.input.group)
      continue
    }
    const proposal = getState().proposal ?? freshProposal()
    if (request.name === 'run_frame') {
      const frame = findByRef(proposal.board.frames, request.input.frame)
      if (!frame) Object.assign(result, { isError: true, text: `There is no frame "${request.input.frame}".` })
      else toRun.set(frame.id, { result, isInside: false })
      continue
    }
    const { selectedId } = useApp.getState()
    const context: ToolContext = { newId, view: toFree(boardNow().view), area: freeSize(), selectedId, facts: factsFor(proposal), hide }
    const applied = applyTool(proposal.board, request, context)
    Object.assign(result, { text: applied.text, isError: !applied.ok })
    const { changedId } = applied
    if (!applied.ok || changedId === undefined) continue
    // When a frame becomes 3D, the ones inside it do too
    const before = new Map(proposal.board.frames.map(frame => [frame.id, frame]))
    const inside = applied.board.frames.filter(frame => frame.id !== changedId && !hasSameInputs(before.get(frame.id)!, frame)).map(frame => frame.id)
    for (const one of [changedId, ...inside]) toRun.set(one, { result, isInside: one !== changedId })
    const runs = Object.fromEntries(Object.entries(proposal.runs).filter(([one]) => one !== changedId && !inside.includes(one)))
    setState({ proposal: { ...proposal, board: applied.board, commands: [...proposal.commands, ...applied.commands], changedIds: [...new Set([...proposal.changedIds, changedId, ...inside])], runs } })
    add({ type: 'step', text: `${STEPS[request.name]} “${nameOfFrame(applied.board.frames.find(({ id: one }) => one === changedId)!)}”` })
  }
  for (const [id, { result, isInside }] of toRun) {
    const { frames } = (getState().proposal ?? freshProposal()).board
    const frame = frames.find(one => one.id === id)!
    if (isInside) result.text += `\nThe frame "${refOf(frames, id)}" inside it is different too.`
    if (useApp.getState().foreignIds.has(id)) {
      result.text += ` ${HIDDEN_CODE}`
      continue
    }
    const done = await run(frames, frame, signal)
    if (signal.aborted) throw new ProviderProblem('stopped')
    const { proposal } = getState()
    if (proposal) setState({ proposal: { ...proposal, runs: { ...proposal.runs, [id]: done } } })
    result.text = `${result.text} ${done.facts.error ? 'Its code has a mistake.' : 'Its code ran.'}\n${asData('result', done.facts)}`.trim()
    result.isError ||= done.facts.error !== undefined
    if (done.facts.error) add({ type: 'step', text: `“${nameOfFrame(frame)}” had a mistake` })
  }
  return results
}

// The conversation

const cleaned = (results: readonly ToolResult[]) => results.map(result => ({ ...result, text: hide(result.text) }))
const notDone = (calls: readonly ToolCall[], text: string) => ({ role: 'results' as const, results: calls.map(({ id, name }) => ({ id, name, text, isError: true })) })

const LAST_ROUND = '\n\nThis was the last round of tools for this question. Answer the user now, without a tool.'

function countTokens({ input, cached, kept, output }: Usage, price: Parameters<typeof costOf>[1] | undefined): void {
  setState(({ usage, cost }) => ({
    usage: { input: usage.input + input, cached: usage.cached + cached, kept: usage.kept + kept, output: usage.output + output },
    cost: cost === null || !price ? null : cost + costOf({ input, cached, kept, output }, price),
  }))
}

/** False after another conversation has begun. */
const isNow = (signal: AbortSignal) => stopping?.signal === signal

/** Asks until the model has nothing more to do. `start`: the number of turns before the question. */
async function converse(start: number, signal: AbortSignal): Promise<void> {
  for (let round = 0; ; round++) {
    const access = currentAccess()
    if (!access) throw new ProviderProblem('wrong-key')
    const { provider, key, address, model } = access
    setState({ status: 'thinking' })
    const adapter = await adapterFor(provider)
    let hasText = false
    const answer = await adapter.ask({
      access: { provider, key, address }, model, instructions: INSTRUCTIONS, tools: TOOLS, turns, signal,
      onText: text => {
        if (signal.aborted) return
        // Text after a tool is a new paragraph
        if (!hasText && getState().entries.at(-1)?.type === 'answer') write('\n\n')
        hasText = true
        write(text)
      },
    })
    if (isNow(signal)) countTokens(answer.usage, access.price)
    if (signal.aborted) throw new ProviderProblem('stopped')
    if (answer.end === 'refused') {
      // It would refuse again as long as it sees the question
      turns = turns.slice(0, start)
      seenBoard = ''
      throw new ProviderProblem('refused')
    }
    if (answer.end === 'cut-off') {
      // Its last call can have half of an input, so nothing of it counts except for the text
      if (answer.text.trim()) turns = [...turns, { role: 'assistant', text: answer.text, calls: [], raw: null }]
      turns = [...turns, { role: 'user', text: 'Your last answer was too long, so its end is missing and none of its tools ran. Go on in smaller parts.' }]
      if (round < ROUNDS) continue
      add({ type: 'note', text: 'The answer was too long and was cut off.' })
      return
    }
    if (answer.calls.length === 0 && !answer.text.trim()) {
      // The providers refuse a conversation that has an empty answer in it
      add({ type: 'note', text: 'The model gave no answer. Ask again, or choose another model.' })
      return
    }
    turns = [...turns, { role: 'assistant', text: answer.text, calls: answer.calls, raw: { provider, model, items: answer.items } }]
    if (answer.calls.length === 0) return
    if (answer.end !== 'tools' || round >= ROUNDS) {
      turns = [...turns, notDone(answer.calls, 'This did not run.')]
      add({ type: 'note', text: `It stopped after ${ROUNDS} rounds, so that it does not go on at your cost. You can ask it to continue.` })
      return
    }
    setState({ status: 'running' })
    let results: ToolResult[]
    try {
      results = cleaned(await carryOut(answer.calls, signal))
      // Also after a new conversation has begun, which must not get any of this
      if (signal.aborted) throw new ProviderProblem('stopped')
    } catch (error) {
      // Every call needs a result before the conversation can go on
      if (isNow(signal)) turns = [...turns, notDone(answer.calls, 'The user stopped this.')]
      throw error
    }
    if (round === ROUNDS - 1) results[results.length - 1].text += LAST_ROUND
    turns = [...turns, { role: 'results', results }]
  }
}

/** Where the question that has no answer yet starts. */
let questionAt = 0

async function answerNow(): Promise<void> {
  const stop = new AbortController()
  stopping = stop
  setState({ canRetry: false })
  try {
    await converse(questionAt, stop.signal)
  } catch (error) {
    // Another conversation has begun
    if (stopping !== stop) return
    // Only the kind of the problem. The rest could have parts of the request
    const problem = error instanceof ProviderProblem ? error : new ProviderProblem('other')
    if (!(error instanceof ProviderProblem)) console.error('[assistant]', error instanceof Error ? error.name : 'Unknown problem')
    if (problem.kind === 'stopped') add({ type: 'note', text: 'Stopped.' })
    else add({ type: 'problem', kind: problem.kind, detail: problem.detail, seconds: problem.seconds })
    setState({ canRetry: problem.kind !== 'stopped' && problem.kind !== 'refused' })
  } finally {
    if (stopping === stop) {
      stopping = null
      setState({ status: 'idle' })
    }
  }
}

/** The user asks something. A proposal that waits is a part of the board for the model, so it can be made better. */
export async function ask(question: string): Promise<void> {
  if (getState().status !== 'idle' || question.trim() === '') return
  const { proposal: last } = getState()
  const waiting = last && rebased(last)
  if (last) setState({ proposal: waiting })
  if (last && !waiting) {
    add({ type: 'note', text: 'The proposal did not fit to the board any more, so it is gone.' })
    news = 'The user changed the board, and your last proposal did not fit to it any more. So it is gone, and the board is without it.'
  }
  boardAsked = boardNow()
  const shown = waiting ?? freshProposal()
  const board = hide(describeBoard(shown.board, { facts: factsFor(shown), hide }))
  const { frames } = shown.board
  const selected = frames.find(({ id }) => id === useApp.getState().selectedId)
  const text = [
    news,
    board === seenBoard ? '' : `This is the board now${waiting ? ', with your proposal, which the user has not kept yet' : ''}:\n${board}`,
    selected && `The user has selected the frame "${refOf(frames, selected.id)}".`,
    `The user asks:\n${hide(question.trim())}`,
  ].filter(Boolean).join('\n\n')
  news = ''
  seenBoard = board
  questionAt = turns.length
  turns = [...turns, { role: 'user', text }]
  add({ type: 'question', text: question.trim() })
  await answerNow()
}

/** After a problem. The same question again, with everything that was done for it already. */
export async function retry(): Promise<void> {
  if (getState().status === 'idle' && getState().canRetry) await answerNow()
}

export const stopAsking = () => stopping?.abort()

// What the user decides

/** One step of undo. False when the board has changed so much that it is not possible. */
export function keepProposal(): boolean {
  const { proposal, status } = getState()
  if (!proposal || status !== 'idle') return false
  if (!keepCommands(proposal.commands, proposal.changedIds)) return false
  setState({ proposal: null })
  add({ type: 'note', text: 'You kept the proposal. Undo takes it back.' })
  news = 'The user kept your last proposal, so it is on the board.'
  const [id] = proposal.changedIds
  select(id)
  showFrame(id)
  return true
}

/** The board was never different, so there is nothing to take back. */
export function rejectProposal(): void {
  if (!getState().proposal || getState().status !== 'idle') return
  setState({ proposal: null })
  add({ type: 'note', text: 'You discarded the proposal. The board is as it was.' })
  news = 'The user did not keep your last proposal, so the board is without it.'
  seenBoard = ''
}

export function newConversation(): void {
  stopping?.abort()
  stopping = null
  turns = []
  ;[seenBoard, news, boardAsked] = ['', '', null]
  setState(NOTHING)
}

/** Another board has a conversation of its own. */
useApp.subscribe(({ history: { board } }, { history: { board: before } }) => {
  if (isAnotherBoard(board, before)) newConversation()
})

/** Somebody else can sign in on the same page, and must not see it. */
useSignedIn.subscribe(({ accountId }, before) => { if (accountId !== before.accountId) newConversation() })
