import { nameOfFrame } from '../../core/code/describe'
import { hasWork } from '../../core/board/inputs'
import { dispatch, duplicateFrame, runByUser } from '../../store/actions'
import { maximize } from '../../store/looking'
import { stopRun } from '../../store/runner'
import { findFrame, useApp } from '../../store/state'
import { toggleStraight } from '../../store/straight'
import Icon from '../../ui/Icon'
import { useOpenTool } from './tools'
import { usePython } from './usePython'

/** What one does most with a frame, at its corner. `render2d/view.ts` puts them there. */
export default function FrameButtons() {
  const frame = useApp(state => findFrame(state, state.selectedId))
  const isWorking = useApp(state => state.runs[state.selectedId ?? '']?.status === 'working')
  const isReady = usePython().state === 'ready'
  // The form has buttons of its own, and its frame is not a part of the board yet
  const isBusy = useOpenTool() !== null
  if (!frame || isBusy) return null
  const { id } = frame
  const name = nameOfFrame(frame)
  return (
    <div role="group" aria-label={`Buttons of ${name}`} className="frame-buttons card flex items-center p-1 rounded-[17px]!">
      {hasWork(frame) && (
        <button className="key key-flat key-icon" onClick={() => (isWorking ? stopRun(id) : runByUser(id))} disabled={!isReady && !isWorking} aria-label={`${isWorking ? 'Stop' : 'Run'} ${name}`} title={isWorking ? 'Stop the code' : 'Run the code (R)'}>
          <Icon name={isWorking ? 'stop' : 'run'} className="w-4.5 h-4.5" />
        </button>
      )}
      {frame.coordinates && (
        <button
          className="key key-flat key-icon" onClick={() => toggleStraight(id)} aria-pressed={frame.coordinates.straight !== undefined}
          aria-label={`Straight axes in ${name}`} title={frame.coordinates.straight ? 'Bend the axes again' : 'Show the same with straight axes'}
        >
          <Icon name={frame.coordinates.straight ? 'bent' : 'straight'} className="w-4.5 h-4.5" />
        </button>
      )}
      <button className="key key-flat key-icon" onClick={() => maximize(id)} aria-label={`Fill the board with ${name}`} title="Fill the board (M)"><Icon name="larger" className="w-4.5 h-4.5" /></button>
      <button className="key key-flat key-icon" onClick={() => duplicateFrame(id)} aria-label={`Duplicate ${name}`} title="Duplicate"><Icon name="copy" className="w-4.5 h-4.5" /></button>
      <button className="key key-flat key-icon" onClick={() => dispatch({ type: 'deleteFrames', ids: [id] })} aria-label={`Delete ${name}`} title="Delete (Del)"><Icon name="trash" className="w-4.5 h-4.5" /></button>
    </div>
  )
}
