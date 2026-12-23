import { useState } from 'react'
import { LIMITS } from '../core/board/limits'
import { dispatch } from '../store/actions'
import { createBoard, deleteBoard, openBoard } from '../store/session'
import { useApp } from '../store/state'
import Modal from './Modal'

const FIELD = 'px-2 py-1 bg-bg-primary border border-border rounded-sm text-sm text-text-primary'
const BUTTON = 'px-2 py-1 text-xs font-medium rounded-sm border border-border text-text-primary hover:bg-hover'
const SAVING = { saved: 'Saved in this browser', pending: 'Saving...', failed: 'Not saved', off: 'Not saved' }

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
      onKeyDown={({ key, currentTarget }) => {
        if (key === 'Enter') currentTarget.blur()
      }}
      onBlur={() => setText(name)}
      className={`w-full ${FIELD}`}
    />
  )
}

/** The name of the open board, and the other boards in this browser. */
export default function BoardMenu() {
  const { id } = useApp(state => state.history.board)
  const { name } = useApp(state => state.history.board.settings)
  const boards = useApp(state => state.boards)
  const saving = useApp(state => state.saving)
  const [isDeleting, setIsDeleting] = useState(false)

  return (
    <div className="absolute top-4 left-4 z-10 w-64 bg-panel-bg/90 backdrop-blur-xs border border-border rounded-lg px-4 py-2 shadow-lg space-y-2">
      <div>
        <h1 className="text-xl font-bold text-text-primary">YuDiMath</h1>
        <p className="text-xs text-text-secondary">Linear Algebra & Calculus Visualizer</p>
      </div>
      <BoardName key={id} name={name} />
      <p role="status" className={`text-xs ${saving === 'failed' || saving === 'off' ? 'text-error' : 'text-text-secondary'}`}>
        {saving === 'saved' && !boards.some(board => board.id === id) ? 'New and empty' : SAVING[saving]}
      </p>
      <select
        aria-label="Open a board"
        value={id}
        onChange={({ target }) => void openBoard(target.value)}
        className={`w-full ${FIELD}`}
      >
        {!boards.some(board => board.id === id) && <option value={id}>{name}</option>}
        {boards.map(board => <option key={board.id} value={board.id}>{board.id === id ? name : board.name}</option>)}
      </select>
      <div className="flex gap-2">
        <button onClick={() => void createBoard()} className={BUTTON}>New board</button>
        <button onClick={() => setIsDeleting(true)} className={`${BUTTON} text-error`}>Delete board</button>
      </div>
      <Modal
        isOpen={isDeleting}
        onClose={() => setIsDeleting(false)}
        title="Delete board"
        message={`Delete the board "${name}" with all its frames? This cannot be undone.`}
        confirmText="Delete"
        onConfirm={() => void deleteBoard()}
        onCancel={() => {}}
        variant="danger"
      />
    </div>
  )
}
