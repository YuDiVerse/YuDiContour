import { useEffect } from 'react'
import { newId } from '../../../core/board/create'
import { PLANES } from '../../../core/board/draft'
import { placedNewFrame } from '../../../core/board/place'
import { addFrame } from '../../../store/actions'
import { freeSize, toFree } from '../../../store/area'
import { chooseMode, choosePlane, draftParent, drawnParts, finishDraft, setDraft, useDraft } from '../../../store/draft'
import { showFrame } from '../../../store/looking'
import { currentBoard, useApp } from '../../../store/state'
import { setDrawing, showList } from '../../../store/ui'
import { Choice } from '../../../ui/fields'
import CoordinatesFields from './CoordinatesFields'
import FormShell from './FormShell'

const STEPS = [
  'Click where the origin of the new frame lies.',
  'Click the end of the base vector i.',
  'Click the end of the base vector j.',
  'Click the end of the base vector k. It leaves the plane.',
]

/** A new frame has none yet. */
const NONE: readonly string[] = []

const close = () => setDrawing(false)

/** A new frame: drawn on the board, or added in a free place with one press. */
export default function FrameForm() {
  const parentId = useApp(state => draftParent(state)?.id)
  return parentId === undefined ? <OnBoard /> : <InSpace key={parentId} />
}

function OnBoard() {
  const mode = useDraft(state => state.mode)
  const coordinates = useDraft(state => state.coordinates)
  const add = () => {
    const { frames, view } = currentBoard()
    const frame = { ...placedNewFrame(frames, toFree(view), freeSize(), { id: newId(), mode }), ...drawnParts() }
    close()
    addFrame(frame)
    showFrame(frame.id)
    showList()
  }
  return (
    <FormShell title="New frame" icon="frame" action="Add it for me" isReady onSubmit={add} onCancel={close}>
      <p className="text-sm text-text-secondary">A frame is a window with its own coordinates. Everything that you draw lies in one.</p>
      <Choice label="Kind" value={mode} options={[{ value: '2d', text: '2D' }, { value: '3d', text: '3D' }]} onChange={chooseMode} />
      <CoordinatesFields mode={mode} coordinates={coordinates} sliders={NONE} onChange={next => useDraft.setState({ coordinates: next })} />
      <p className="message">Drag over the board to draw the frame where you want it. Drag inside another frame to put it there.</p>
    </FormShell>
  )
}

/** Inside a 3D frame the user chooses the origin and the base vectors, one after the other. */
function InSpace() {
  const plane = useDraft(state => state.plane)
  const points = useDraft(({ draft }) => draft?.points.length ?? 0)
  const problem = useDraft(state => state.problem)
  // What was begun ends with the form, also when the user selects another frame
  useEffect(() => () => setDraft(null), [])
  return (
    <FormShell title="Draw a frame in 3D" icon="frame" action="Finish" isReady={points > 0} onSubmit={() => { if (finishDraft()) close() }} onCancel={close}>
      <p aria-live="polite" className="font-medium">{STEPS[Math.min(points, 3)]}{points > 0 && points < 4 && ' Or finish with the usual base vectors.'}</p>
      {problem && <p role="alert" className="message tone-warning">{problem}</p>}
      <Choice
        label="Plane" value={plane} onChange={choosePlane}
        options={PLANES.map(one => ({ value: one, text: one, isDisabled: points > 0 && one !== plane }))}
      />
      <p className="text-sm text-text-secondary">Drag to turn the picture. For a frame on the board, click on the empty board first.</p>
    </FormShell>
  )
}
