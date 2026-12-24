import { useState } from 'react'
import { LIMITS } from '../../core/board/limits'
import { dispatch, redoChange, undoChange } from '../../store/actions'
import { useApp } from '../../store/state'
import { openDialog, togglePanel, useUi } from '../../store/ui'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'
import Logo from '../../ui/Logo'
import { runShown, useRunState } from './running'
import { closeTool, useOpenTool } from './tools'

const SAVING = { saved: 'Saved', pending: 'Saving…', failed: 'Not saved', off: 'Not saved' }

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
      className="w-full h-7 px-2 rounded-md border border-transparent bg-transparent font-bold text-ellipsis hover:border-edge focus:bg-board"
    />
  )
}

function SaveState() {
  const saving = useApp(state => state.saving)
  const isNew = useApp(({ boards, history }) => !boards.some(({ id }) => id === history.board.id))
  const text = saving === 'saved' && isNew ? 'New' : SAVING[saving]
  return <p role="status" className={`px-2 text-xs truncate ${saving === 'failed' || saving === 'off' ? 'text-error' : 'text-text-secondary'}`}>{text}{text === SAVING.saved && <span className="max-sm:sr-only"> in this browser</span>}</p>
}

export default function TopBar() {
  const { id, settings: { name } } = useApp(state => state.history.board)
  const canUndo = useApp(({ history, trialId }) => history.past.length > 0 || trialId !== null)
  const canRedo = useApp(({ history, trialId }) => history.future.length > 0 && trialId === null)
  const isPanelOpen = useUi(state => state.isPanelOpen)
  const hasForm = useOpenTool() !== null
  const { isWorking, isReady, hasCode } = useRunState()

  return (
    <header className="flex items-center gap-2 max-sm:gap-0.5 px-3 max-sm:px-1.5 h-14 border-b bg-panel">
      <Link to={{ page: 'home' }} className="key key-flat px-1.5" title="All boards"><Logo /><span className="sr-only">All boards</span></Link>
      <div className="flex-1 min-w-0 max-w-80">
        <BoardName key={id} name={name} />
        <SaveState />
      </div>
      <div className="flex-1 max-sm:hidden" />
      <button className="key key-flat key-icon" onClick={undoChange} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
      <button className="key key-flat key-icon" onClick={redoChange} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon name="redo" /></button>
      <button className="key key-main max-sm:hidden" onClick={runShown} disabled={!isWorking && !(isReady && hasCode)} title={isWorking ? 'Stop the code' : 'Run the code of the selected frame, or of all frames (Ctrl+Enter)'}>
        <Icon name={isWorking ? 'stop' : 'run'} className="w-4 h-4" />{isWorking ? 'Stop' : 'Run'}
      </button>
      <button className="key max-sm:key-flat max-sm:key-icon max-sm:border-transparent max-sm:bg-transparent max-sm:shadow-none" onClick={() => openDialog('share')} aria-label="Share" title="Save as a picture or a file">
        <Icon name="share" className="w-4.5 h-4.5" /><span className="max-sm:hidden">Share</span>
      </button>
      <button className="key key-flat key-icon" onClick={() => openDialog('settings')} aria-label="Settings" title="Settings"><Icon name="settings" /></button>
      <button className="key key-flat key-icon max-sm:hidden" onClick={() => openDialog('shortcuts')} aria-label="Keyboard and mouse" title="Keyboard and mouse (?)"><Icon name="help" /></button>
      <button className="key key-icon" onClick={() => { if (hasForm) closeTool(); else togglePanel() }} aria-expanded={isPanelOpen || hasForm} aria-controls="panel" aria-label="Panel" title="Objects, code and properties (\)">
        <Icon name="panel" className="w-5 h-5 max-lg:hidden" /><Icon name="sheet" className="w-5 h-5 lg:hidden" />
      </button>
    </header>
  )
}
