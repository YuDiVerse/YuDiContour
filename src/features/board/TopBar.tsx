import { useState, type CSSProperties } from 'react'
import { LIMITS } from '../../core/board/limits'
import { dispatch, redoChange, undoChange } from '../../store/actions'
import { seenBy, useOpenRecord, useSaveStatus } from '../../store/saveStatus'
import { useApp } from '../../store/state'
import { openDialog, togglePanel, useUi } from '../../store/ui'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import ThemeButton from '../../ui/ThemeButton'
import { runShown, useRunState } from './running'
import { closeTool, useOpenTool } from './tools'

/** Every name on the way counts, except an empty one. The field keeps what the user types, also a space at the end. */
function BoardName({ name }: { name: string }) {
  const [text, setText] = useState(name)
  const [last, setLast] = useState(name)
  if (last !== name) {
    setLast(name)
    if (text.trim() !== name) setText(name)
  }
  return (
    <input
      aria-label="Name of the board"
      value={text}
      maxLength={LIMITS.nameLength}
      onChange={({ target }) => {
        setText(target.value)
        const next = target.value.trim()
        if (next) dispatch({ type: 'changeSettings', changes: { name: next } })
      }}
      onKeyDown={({ key, currentTarget }) => { if (key === 'Enter') currentTarget.blur() }}
      onBlur={() => setText(name)}
      style={{ fieldSizing: 'content' } as CSSProperties} className="min-w-16 max-w-full h-9 px-2 rounded-lg bg-transparent font-semibold text-base text-ellipsis hover:bg-(--ring)"
    />
  )
}

function SaveState() {
  const { text, detail, isProblem, hasMore, opens = 'cloud' } = useSaveStatus()
  const words = <>{text}{detail && <span className="max-xl:sr-only">{detail}</span>}</>
  return (
    // On a phone there is only room for what the user has to do something about, and for what has the focus
    <p role="status" className={`px-2 text-sm truncate ${isProblem ? 'shrink-0 max-w-1/2 text-error' : 'max-md:not-focus-within:sr-only short:not-focus-within:sr-only text-text-secondary'}`}>
      {hasMore ? <button className="min-h-6 max-w-full truncate underline decoration-dotted underline-offset-4" onClick={() => openDialog(opens)}>{words}</button> : words}
    </p>
  )
}

/** Who else can see the board. A board that is in no account cannot be shared, so there is nothing to say. */
function SeenBy() {
  const record = useOpenRecord()
  if (!record) return null
  const { text, icon } = seenBy(record.share)
  return (
    <button className={`shrink-0 flex items-center gap-1.5 min-h-7 px-2 rounded-lg text-sm text-text-secondary hover:bg-(--ring) ${record.share ? '' : 'max-xl:hidden'}`} onClick={() => openDialog('share')} aria-label={`Seen by: ${text}`} title="Who can open this board">
      <Icon name={icon} className="w-4 h-4" /><span className="max-lg:hidden">{text}</span>
    </button>
  )
}

/** `isCovered`: the large panel of a small screen lies above it. */
export default function TopBar({ isCovered }: { isCovered: boolean }) {
  const { id, settings: { name } } = useApp(state => state.history.board)
  const canUndo = useApp(({ history, trialId }) => history.past.length > 0 || trialId !== null)
  const canRedo = useApp(({ history, trialId }) => history.future.length > 0 && trialId === null)
  const isPanelOpen = useUi(state => state.isPanelOpen)
  const hasForm = useOpenTool() !== null
  const { isWorking, isReady, hasCode } = useRunState()

  return (
    <header inert={isCovered} className="flex items-center gap-1 max-sm:gap-0 px-3 max-sm:px-1.5 h-16 max-sm:h-14 short:h-13">
      <Link to={{ page: 'boards' }} className="key key-flat key-icon" title="My boards"><Logo /><span className="sr-only">My boards</span></Link>
      <div className="flex-1 min-w-0 flex items-center">
        <BoardName key={id} name={name} />
        <SaveState />
        <SeenBy />
      </div>
      <button className="key key-flat key-icon" onClick={undoChange} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
      <button className="key key-flat key-icon" onClick={redoChange} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon name="redo" /></button>
      <span className="contents max-md:hidden short:hidden">
        <ThemeButton />
        <button className="key key-flat key-icon" onClick={() => openDialog('shortcuts')} aria-label="Keyboard and mouse" title="Keyboard and mouse (?)"><Icon name="help" /></button>
        <button className="key key-flat key-icon" onClick={() => openDialog('settings')} aria-label="Settings" title="Settings"><Icon name="settings" /></button>
        <button className="key ml-2" onClick={runShown} disabled={!isWorking && !(isReady && hasCode)} title={isWorking ? 'Stop the code' : 'Run the code of the selected frame, or of all frames (Ctrl+Enter)'}>
          <Icon name={isWorking ? 'stop' : 'run'} className="w-4 h-4" />{isWorking ? 'Stop' : 'Run'}
        </button>
      </span>
      <button className="key key-solid max-md:key-icon max-md:bg-transparent! max-md:text-text-primary! md:mx-1.5" onClick={() => openDialog('share')} aria-label="Share" title="Share it with a link, a picture or a file">
        <Icon name="share" className="w-5 h-5 md:w-4.5 md:h-4.5" /><span className="max-md:hidden">Share</span>
      </button>
      <button className="key key-flat key-icon" onClick={() => { if (hasForm) closeTool(); else togglePanel() }} aria-expanded={isPanelOpen || hasForm} aria-controls="panel" aria-label="Panel" title="Objects, code, properties and the AI assistant (\)">
        <Icon name="panel" className="w-5 h-5 max-lg:hidden" /><Icon name="sheet" className="w-5 h-5 lg:hidden" />
      </button>
    </header>
  )
}
