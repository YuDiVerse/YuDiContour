import { drawnOf } from '../../core/board/scene'
import type { Frame } from '../../core/board/schema'
import { countText, describeFrame, listObjects, nameOfFrame } from '../../core/code/describe'
import { loadPython } from '../../runtime/python'
import { goToLine, select } from '../../store/actions'
import { minimize } from '../../store/looking'
import { useMoving } from '../../store/moving'
import { TOUCH, WIDE } from '../../store/screen'
import { useOpenRecord } from '../../store/saveStatus'
import { findFrame, useApp, type AppState, type Run } from '../../store/state'
import { openDialog, openPanel, useUi } from '../../store/ui'
import Icon, { type IconName } from '../../ui/Icon'
import Link from '../../ui/Link'
import { frameInHand } from './running'
import { pressTool, useOpenTool, type ToolName } from './tools'
import { useClickText } from './useClickText'
import { useMedia } from './useMedia'
import { usePython } from './usePython'

/** What lies above the board. None of it takes a click that is meant for the board. */

/** An empty board asks what to do, because an empty grid tells a new user nothing. */
export function EmptyBoard() {
  const isEmpty = useApp(state => state.history.board.frames.length === 0)
  const isBusy = useOpenTool() !== null
  if (!isEmpty || isBusy) return null
  const starts: { tool: ToolName; icon: IconName; text: string }[] = [
    { tool: 'function', icon: 'function', text: 'A function' },
    { tool: 'vector', icon: 'vector', text: 'A vector' },
    { tool: 'surface', icon: 'surface', text: 'A surface in 3D' },
  ]
  return (
    <div className="absolute inset-0 pb-(--dock) flex items-center justify-center pointer-events-none">
      <section aria-label="Start here" className="quiet pointer-events-auto max-w-2xl p-4 text-center">
        <h1 className="text-5xl max-sm:text-4xl short:text-2xl">What do you want to see?</h1>
        <div className="flex flex-wrap justify-center gap-3 mt-7 short:mt-3">
          {starts.map(({ tool, icon, text }) => (
            <button key={tool} className="key key-large card" onClick={() => pressTool(tool)}><Icon name={icon} className="text-link" />{text}</button>
          ))}
        </div>
        <p className="mt-6 short:mt-2 text-text-secondary">Or look at one of the <Link to={{ page: 'examples' }} className="link">examples</Link>, or <button className="link" onClick={() => openPanel('assistant')}>ask the assistant</button>.</p>
      </section>
    </div>
  )
}

/** The way back from a frame that fills the board. */
export function MaximizedHeader() {
  const frame = useApp(state => findFrame(state, state.maximized?.id ?? null))
  if (!frame) return null
  return (
    <div data-covers className="absolute left-3 top-1 flex items-center gap-1 max-w-[calc(100%-1.5rem)]">
      <button className="key key-flat" onClick={minimize} title="Back to the board (Esc)"><Icon name="smaller" className="w-4.5 h-4.5" />Show the board</button>
      <h2 className="sr-only">{nameOfFrame(frame)}</h2>
    </div>
  )
}

/** Python loads while the user looks around already. The steps are the real ones. */
export function PythonState() {
  const python = usePython()
  if (python.state === 'ready') return null
  if (python.state === 'failed') {
    return (
      <div role="alert" className="message tone-error shadow-(--float)">
        <p><b>Python could not start.</b> {python.message}. You can still look around, but no code runs.</p>
        <button className="key mt-2" onClick={loadPython}>Try again</button>
      </div>
    )
  }
  return (
    <p role="status" className="card inline-flex items-center gap-2.5 px-4 py-2 rounded-full! text-xs text-text-secondary">
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: python.of }, (_, step) => <i key={step} className={`w-4 h-1 rounded-full ${step < python.step ? 'bg-primary' : step === python.step ? 'bg-primary animate-pulse' : 'bg-line'}`} />)}
      </span>
      Loading Python<span className="sr-only">: {python.text}</span>
    </p>
  )
}

/** The first thing that a run has to tell. */
function newsOf(run: Run | undefined): { text: string; line: number | null; isError: boolean } | null {
  if (run?.status === 'failed') return { text: run.error.message.split('\n')[0], line: run.error.line, isError: true }
  if (run?.status === 'stopped') return { text: run.message, line: null, isError: false }
  return run?.status === 'done' && run.warnings.length > 0 ? { text: run.warnings[0], line: null, isError: false } : null
}

/** The frame that has something to tell: the one in hand, or else the first one of the board with news. */
const frameWithNews = (state: AppState) => frameInHand(state) ?? state.history.board.frames.find(({ id }) => newsOf(state.runs[id]) !== null)

/** A picture that is not there, or not whole, always has a reason. It stands here when the panel does not show it. */
export function RunNews() {
  const frame = useApp(frameWithNews)
  const isNamed = useApp(state => frameInHand(state) === undefined)
  const run = useApp(state => (frame ? state.runs[frame.id] : undefined))
  const isInPanel = useUi(state => state.isPanelOpen && state.tab === 'code')
  const hasPanel = useUi(state => state.hasPanel)
  const isBusy = useOpenTool() !== null
  const news = newsOf(run)
  if (!frame || !news || isInPanel || isBusy) return null
  return (
    <div className={`message shadow-(--float) w-full flex items-center gap-3 ${news.isError ? 'tone-error' : 'tone-warning'}`} data-testid="run-news">
      <p className="flex-1 min-w-0 line-clamp-3 break-words">{isNamed && `${nameOfFrame(frame)}. `}{news.line !== null && <b>Line {news.line}: </b>}{news.text}</p>
      {hasPanel && <button className="link shrink-0 min-h-6" onClick={() => { if (news.line !== null) return goToLine(frame.id, news.line); select(frame.id); openPanel('code') }}>Show</button>}
    </div>
  )
}

/** What the next click of a new object does, or why the object in hand does not move. */
export function HandNews() {
  const click = useClickText()
  // On a small screen the form is nothing else than this text
  const isInForm = !useMedia(WIDE, true)
  const { note, says, isMoving, isUp } = useMoving()
  const isInSpace = useApp(state => useMoving.getState().picked !== null && findFrame(state, state.selectedId)?.mode === '3d')
  const isTouch = useMedia(TOUCH)
  const hasPanel = useUi(state => state.hasPanel)
  const text = says && !says.isQuiet ? says.text : (click ? !isInForm && click : note?.text ?? (isMoving && isInSpace && !isTouch && 'With Shift it goes up and down.'))
  // It is always there, because a screen reader does not read what comes together with its text
  const quiet = <p className="sr-only" role="status">{says?.isQuiet && says.text}</p>
  if (!text && !(isInSpace && isTouch && !click)) return quiet
  return (
    <>
    {quiet}
    <div className="message shadow-(--float) flex items-center gap-3" role="status" data-testid="hand-news">
      {text
        ? <p className="flex-1 min-w-0">{text}</p>
        // A finger has no Shift
        : <button className="key" aria-pressed={isUp} onClick={() => useMoving.setState({ isUp: !isUp })}>Move up and down</button>}
      {!says && !click && hasPanel && note?.line != null && <button className="link shrink-0 min-h-6" onClick={() => goToLine(note.frameId, note.line!)}>Show the line</button>}
    </div>
    </>
  )
}

/** The work is safe here, and it does not reach the account before the user has decided. */
export function CloudNews() {
  const problem = useOpenRecord()?.problem
  if (problem !== 'conflict' && problem !== 'in-trash') return null
  return (
    <div className="message shadow-(--float) w-full flex items-center gap-3 tone-error" role="alert">
      <p className="flex-1 min-w-0">{problem === 'conflict' ? 'Changed on another device too.' : 'Put into the trash on another device.'} Your version is safe here.</p>
      <button className="key shrink-0" onClick={() => openDialog('cloud')}>Choose</button>
    </div>
  )
}

/** Tells people who cannot see the picture what a run did. */
export function Announcer() {
  const text = useApp(state => {
    const frame = frameInHand(state)
    return (frame ? [frame] : state.history.board.frames).map(one => resultOf(one, state)).filter(Boolean).join('. ')
  })
  return <p role="status" aria-live="polite" className="sr-only" data-testid="announcer">{text}</p>
}

function resultOf(frame: Frame, { runs, scenes }: AppState): string {
  const run = runs[frame.id]
  if (!run || run.status === 'working') return ''
  if (run.status === 'stopped') return `${nameOfFrame(frame)}: ${run.message}`
  if (run.status === 'failed') return `${nameOfFrame(frame)} has a mistake${run.error.line === null ? '' : ` in line ${run.error.line}`}: ${run.error.message}`
  return [`${nameOfFrame(frame)}: done, ${countText(drawnOf(scenes[frame.id] ?? []).length)}`, ...run.warnings].join('. ')
}

/** What the canvas shows, for people who cannot see it. The object list has the details. */
export function BoardText({ id }: { id: string }) {
  const hasPanel = useUi(state => state.hasPanel)
  const text = useApp(({ history: { board: { frames } }, scenes, drawnBy }) => {
    if (frames.length === 0) return 'The board is empty.'
    const each = frames.slice(0, 10).map(frame => describeFrame(frame, listObjects(scenes[frame.id] ?? [], drawnBy[frame.id] === frame.code ? frame.code : null, frame)))
    return `${frames.length === 1 ? '1 frame' : `${frames.length} frames`}. ${each.join('. ')}`
  })
  return <p id={id} className="sr-only">{text}{hasPanel && ' Press the question mark for the list of keys.'}</p>
}
