import { useEffect } from 'react'
import { PLANES } from '../core/board/draft'
import { choosePlane, draftParent, finishDraft, setDraft, useDraft } from '../store/draft'
import { useApp } from '../store/state'

const STEPS = [
  'Click where the origin of the new frame lies.',
  'Click the end of the base vector i.',
  'Click the end of the base vector j.',
  'Click the end of the base vector k. It leaves the plane.',
]

interface DrawingGuideProps {
  onDrawingEnd: () => void
}

/** Says what the next click does while the user draws a frame inside a 3D frame. */
export default function DrawingGuide({ onDrawingEnd }: DrawingGuideProps) {
  const parentId = useApp(state => draftParent(state)?.id)
  return parentId === undefined ? null : <Guide key={parentId} onDrawingEnd={onDrawingEnd} />
}

function Guide({ onDrawingEnd }: DrawingGuideProps) {
  const plane = useDraft(state => state.plane)
  const points = useDraft(({ draft }) => draft?.points.length ?? 0)
  const problem = useDraft(state => state.problem)
  // What was begun ends with the guide, also when the user selects another frame
  useEffect(() => () => setDraft(null), [])

  const button = 'px-2 py-1 rounded-sm text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed'
  return (
    <section
      aria-label="Draw a frame in 3D"
      className="fixed bottom-28 left-1/2 -translate-x-1/2 z-[60] w-[min(34rem,calc(100vw-2rem))] px-4 py-3 rounded-lg border border-primary shadow-lg bg-panel-bg text-sm text-text-primary space-y-2"
    >
      <p aria-live="polite">{STEPS[Math.min(points, 3)]}{points > 0 && points < 4 && ' Or finish with the usual base vectors.'}</p>
      {problem && <p role="alert" className="text-warning">{problem}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-text-secondary">Plane</span>
        {PLANES.map(one => (
          <button
            key={one}
            aria-pressed={plane === one}
            disabled={points > 0}
            onClick={() => choosePlane(one)}
            className={`${button} ${plane === one ? 'bg-primary text-white' : 'bg-bg-primary border border-border hover:bg-hover'}`}
          >
            {one}
          </button>
        ))}
        <span className="flex-1" />
        <button onClick={() => { if (finishDraft()) onDrawingEnd() }} disabled={points === 0} className={`${button} bg-primary text-white hover:bg-blue-600`} title="Finish (Enter)">Finish</button>
        <button onClick={onDrawingEnd} className={`${button} border border-border hover:bg-hover`} title="Cancel (Esc)">Cancel</button>
      </div>
    </section>
  )
}
