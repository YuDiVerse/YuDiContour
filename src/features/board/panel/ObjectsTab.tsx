import { useEffect, useMemo, useRef } from 'react'
import type { Frame } from '../../../core/board/schema'
import { readForm } from '../../../core/code/builders'
import { lineOf, splitName } from '../../../core/code/call'
import { describeObjects, listObjects, nameOfFrame, type ListedObject } from '../../../core/code/describe'
import { goToLine, runByUser, select } from '../../../store/actions'
import { editLine } from '../../../store/building'
import { showFrame } from '../../../store/looking'
import { indexOf, useMoving } from '../../../store/moving'
import { useApp } from '../../../store/state'
import Icon from '../../../ui/Icon'
import { usePython } from '../usePython'

const EMPTY: ListedObject[] = []

function useObjects({ id, code, mode, coordinates }: Frame): ListedObject[] {
  const scene = useApp(state => state.scenes[id])
  const drawnBy = useApp(state => state.drawnBy[id])
  return useMemo(() => (scene ? listObjects(scene, drawnBy === code ? code : null, { mode, coordinates }) : EMPTY), [scene, drawnBy, code, mode, coordinates])
}

/** The text stands above more than this many objects. */
const MOST = 50

/** Whether this is the object in hand. Many from one line are one item. */
const useIsPicked = ({ id }: Frame, { object, line, isAlone }: ListedObject) => useMoving(({ picked }) => {
  if (picked?.frameId !== id) return false
  const scene = useApp.getState().scenes[id] ?? []
  return scene[indexOf(scene, picked)] === object || (line !== null && object.line === picked.line && (object.about !== undefined || (!isAlone && object.type === picked.type)))
})

function ObjectRow({ frame, item }: { frame: Frame; item: ListedObject }) {
  const { title, detail, line, isAlone, object } = item
  const isPicked = useIsPicked(frame, item)
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => { if (isPicked) row.current?.scrollIntoView({ block: 'nearest' }) }, [isPicked])
  const isEditable = isAlone && line !== null && readForm(splitName(lineOf(frame.code, line) ?? '')[1], frame) !== null
  const color = 'color' in object ? object.color : undefined
  const remove = () => {
    void import('../../../store/dragging').then(({ deleteLine }) => deleteLine(frame, line!))
  }
  const animate = () => void import('../../../store/animating').then(({ startAnimating }) => startAnimating(frame.id, line!))
  const pick = () => void import('../../../store/nudging').then(({ takeNext }) => {
    takeNext(frame.id, object)
    showFrame(frame.id)
  })
  const edit = () => { if (line !== null && !(isEditable && editLine(frame, line))) goToLine(frame.id, line) }
  return (
    <li ref={row} className={`group flex items-center pr-1 rounded-xl ${isPicked ? 'bg-raised' : 'hover:bg-raised'}`}>
      <button className="flex-1 min-w-0 min-h-10 pointer-coarse:min-h-11 flex items-center gap-2.5 pl-3 text-left rounded-xl" aria-pressed={isPicked} data-object onClick={pick}>
      <span className="w-3 h-3 shrink-0 rounded-full" style={{ background: color ?? 'linear-gradient(90deg, var(--color-height-1), var(--color-height-3), var(--color-height-5))' }} aria-hidden="true" />
      <span className="flex-1 min-w-0 py-1.5">
        <span className="block text-sm truncate" title={title}>{title}</span>
        {detail && <span className="block text-xs text-text-secondary truncate" title={detail}>{detail}</span>}
      </span>
      </button>
      {line !== null && (
        <>
          <button className="key key-flat key-icon" onClick={edit} aria-label={`${isEditable ? 'Change' : 'Show the code of'} ${title}`} title={isEditable ? 'Change' : 'Show the code'}><Icon name={isEditable ? 'edit' : 'code'} className="w-4 h-4" /></button>
          {isAlone && <button className="key key-flat key-icon" onClick={animate} aria-label={`Animate ${title}`} title="Animate"><Icon name="animate" className="w-4 h-4" /></button>}
          {isAlone && <button className="key key-flat key-icon" onClick={remove} aria-label={`Delete ${title}`} title="Delete"><Icon name="trash" className="w-4 h-4" /></button>}
        </>
      )}
    </li>
  )
}

function FrameItem({ frame, children }: { frame: Frame; children: readonly Frame[] }) {
  const objects = useObjects(frame)
  const isSelected = useApp(state => state.selectedId === frame.id)
  const isForeign = useApp(state => state.foreignIds.has(frame.id))
  const run = useApp(state => state.runs[frame.id])
  const isReady = usePython().state === 'ready'
  // The picture shows other numbers than the code until the pointer lets go
  const isMoving = useMoving(state => state.isMoving && state.picked?.frameId === frame.id)
  const isChanged = useApp(state => frame.code.trim() !== '' && state.drawnBy[frame.id] !== frame.code)
  return (
    <li>
      <button
        aria-pressed={isSelected}
        onClick={() => { select(frame.id); showFrame(frame.id) }}
        className={`relative w-full flex items-center gap-2 min-h-10 pointer-coarse:min-h-11 px-3 rounded-xl text-left font-semibold ${isSelected ? 'bg-raised' : 'hover:bg-raised'}`}
      >
        <Icon name="frame" className={`w-4 h-4 ${isSelected ? 'text-link' : 'text-text-secondary'}`} />
        <span className="flex-1 truncate">{nameOfFrame(frame)}</span>
        <span className="text-xs font-mono text-text-secondary">{frame.mode.toUpperCase()}</span>
        <span className="sr-only">. {describeObjects(objects)}</span>
      </button>
      <div className="ml-3">
        {objects.length > 0 && (
          <ul aria-label={`Objects of ${nameOfFrame(frame)}`}>
            {objects.slice(0, MOST).map((item, index) => <ObjectRow key={index} frame={frame} item={item} />)}
          </ul>
        )}
        {objects.length > MOST && <p className="px-3 py-1 text-xs text-text-secondary">and {objects.length - MOST} more</p>}
        {objects.length === 0 && !isChanged && <p className="px-3 py-1.5 text-sm text-text-secondary">Empty. Choose a tool to add something.</p>}
        {isForeign
          ? <Hint text="Its code waits, and did not run yet." action="Look at the code" onClick={() => goToLine(frame.id, 1)} />
          : run?.status === 'failed'
            ? <Hint isError text={`${run.error.line === null ? '' : `Line ${run.error.line}: `}${run.error.message.split('\n')[0]}`} action="Show" onClick={() => goToLine(frame.id, run.error.line ?? 1)} />
            : isChanged && isReady && !isMoving && run?.status !== 'working' && <Hint text="The code changed since the last run." action="Run" onClick={() => runByUser(frame.id)} />}
        {children.length > 0 && <Frames frames={children} />}
      </div>
    </li>
  )
}

function Hint({ text, action, onClick, isError }: { text: string; action: string; onClick: () => void; isError?: boolean }) {
  return (
    <p className={`mx-2 my-1.5 message ${isError ? 'tone-error' : 'tone-warning'} flex items-center gap-2`}>
      <span className="flex-1 min-w-0 break-words">{text}</span>
      <button className="link shrink-0 min-h-6" onClick={onClick}>{action}</button>
    </p>
  )
}

function Frames({ frames }: { frames: readonly Frame[] }) {
  const all = useApp(state => state.history.board.frames)
  return (
    <ul className="space-y-1.5">
      {frames.map(frame => <FrameItem key={frame.id} frame={frame} children={all.filter(({ parentId }) => parentId === frame.id)} />)}
    </ul>
  )
}

/** Everything on the board in words: for selecting, for changing, and for people who cannot see the canvas. */
export default function ObjectsTab() {
  const all = useApp(state => state.history.board.frames)
  const frames = all.filter(({ parentId }) => parentId === null)
  return (
    <section aria-label="Everything on the board" className="px-2 pb-3">
      {frames.length === 0
        ? <p className="p-3 text-sm text-text-secondary">Nothing is here yet. The tools on the board add vectors, functions, curves and more. Everything that you add is in this list.</p>
        : <Frames frames={frames} />}
    </section>
  )
}
