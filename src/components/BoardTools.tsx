import { useRef, useState, useSyncExternalStore } from 'react'
import type { ReadResult } from '../core/board/file'
import { addFramesOf, clearBoard, currentZoom, dispatch, redoChange, resetZoom, undoChange, zoomBy } from '../store/actions'
import { openImported } from '../store/session'
import { currentBoard, findFrame, useApp } from '../store/state'
import { downloadBoard, readBoardFile } from '../storage/files'
import { chooseTheme, onThemeChange, themeName } from '../store/theme'
import Modal from './Modal'
import Toolbar from './Toolbar'

const MOST_PROBLEMS = 5
/** For one press of a zoom button. */
const ZOOM_STEP = 1.2

const listOf = (problems: string[]) => [
  ...problems.slice(0, MOST_PROBLEMS).map(problem => `• ${problem}`),
  ...(problems.length > MOST_PROBLEMS ? [`and ${problems.length - MOST_PROBLEMS} more`] : []),
].join('\n')

interface BoardToolsProps {
  isDrawing: boolean
  onDrawingToggle: () => void
}

/** The toolbar, connected to the board or to the maximized frame, and the dialogs of an import. */
export default function BoardTools({ isDrawing, onDrawingToggle }: BoardToolsProps) {
  const maximized = useApp(state => findFrame(state, state.maximized?.id ?? null))
  const gridStep = useApp(state => (findFrame(state, state.maximized?.id ?? null) ?? state.history.board.settings).gridStep)
  const zoom = useApp(state => currentZoom(state).zoom)
  const [least, most] = useApp(state => currentZoom(state).limits)
  const canUndo = useApp(state => state.history.past.length > 0)
  const theme = useSyncExternalStore(onThemeChange, themeName)
  const canRedo = useApp(state => state.history.future.length > 0)
  const fileInput = useRef<HTMLInputElement>(null)
  const [imported, setImported] = useState<ReadResult | null>(null)

  return (
    <div className={`absolute bottom-4 left-4 ${maximized ? 'z-[60]' : 'z-10'}`}>
      <Toolbar
        gridStep={gridStep}
        onGridStepChange={step => dispatch(maximized
          ? { type: 'changeFrame', id: maximized.id, changes: { gridStep: step } }
          : { type: 'changeSettings', changes: { gridStep: step } })}
        zoom={zoom}
        canZoomIn={zoom < most}
        canZoomOut={zoom > least}
        onZoomIn={() => zoomBy(ZOOM_STEP)}
        onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
        onZoomReset={resetZoom}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undoChange}
        onRedo={redoChange}
        onExport={() => downloadBoard(currentBoard())}
        onImport={() => fileInput.current?.click()}
        onClear={clearBoard}
        theme={theme}
        onThemeChange={chooseTheme}
        isDrawing={isDrawing}
        onDrawingToggle={onDrawingToggle}
      />
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="Board file"
        hidden
        onChange={async ({ target }) => {
          const file = target.files?.[0]
          if (file) setImported(await readBoardFile(file))
          // The same file can be chosen again
          target.value = ''
        }}
      />
      {imported?.ok === false && (
        <Modal
          isOpen
          onClose={() => setImported(null)}
          title="This file cannot be imported"
          message={`Your board did not change.\n\n${listOf(imported.problems)}`}
          onConfirm={() => {}}
          variant="danger"
        />
      )}
      {imported?.ok && (
        <Modal
          isOpen
          onClose={() => setImported(null)}
          title="Import a board"
          message={`"${imported.board.settings.name}" has ${imported.board.frames.length} ${imported.board.frames.length === 1 ? 'frame' : 'frames'}. Its code does not run before you press Run.`}
          confirmText="Open as a new board"
          onConfirm={() => void openImported(imported.board)}
          secondaryText="Add to this board"
          onSecondary={() => addFramesOf(imported.board)}
          onCancel={() => {}}
        />
      )}
    </div>
  )
}
