import type { Frame, Mode } from '../core/board/schema'
import { dispatch, duplicateFrame, maximize, minimize } from '../store/actions'
import { findFrame, useApp } from '../store/state'
import { FramePropertiesEditor } from './FramePropertiesEditor'
import ParameterSliders from './ParameterSliders'
import ViewSection from './ViewSection'

const SMALL_BUTTON = 'px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded-sm transition-colors'

export default function PropertiesPanel({ frame }: { frame: Frame }) {
  const { id, mode } = frame
  const isMaximized = useApp(state => state.maximized?.id === id)
  // A frame inside a 3D frame is a part of its picture: it has no camera and no 2D form
  const isInside3D = useApp(state => findFrame(state, frame.parentId)?.mode === '3d')

  return (
    <div className="h-full px-4 pt-4 pb-0 flex flex-col min-h-0">
      <div className="mb-4 shrink-0">
        <h2 className="sr-only">Frame Properties</h2>
        <div className="flex justify-end gap-1">
          <button onClick={() => duplicateFrame(id)} className={SMALL_BUTTON}>Duplicate</button>
          {!(mode === '3d' && isInside3D) && (
            <button
              onClick={() => (isMaximized ? minimize() : maximize(id))}
              className={SMALL_BUTTON}
              title={isMaximized ? 'Minimize (F11 or Esc)' : undefined}
            >
              {isMaximized ? 'Minimize' : 'Maximize'}
            </button>
          )}
          <button
            onClick={() => dispatch({ type: 'deleteFrames', ids: [id] })}
            className="px-2 py-1 text-xs font-medium text-error hover:bg-error/20 border border-error/50 hover:border-error rounded-sm transition-colors"
            title="Delete Frame (Delete key)"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="mb-4 shrink-0">
        <h3 className="text-sm font-medium text-text-secondary mb-2">Mode</h3>
        <div className="flex gap-2">
          {(['2d', '3d'] satisfies Mode[]).map(one => (
            <button
              key={one}
              aria-pressed={mode === one}
              disabled={one === '2d' && isInside3D}
              title={one === '2d' && isInside3D ? 'A frame inside a 3D frame is always 3D' : undefined}
              onClick={() => dispatch({ type: 'setMode', id, mode: one })}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                mode === one ? 'bg-primary text-white' : 'bg-bg-primary text-text-secondary hover:bg-bg-secondary'
              }`}
            >
              {one.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto properties-panel-scrollable pb-4 space-y-4">
        <FramePropertiesEditor frame={frame} />

        <ViewSection frame={frame} />

        <ParameterSliders frame={frame} />
      </div>
    </div>
  )
}
