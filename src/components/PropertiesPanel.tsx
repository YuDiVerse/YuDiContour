import type { Frame, Mode } from '../core/board/schema'
import { DEFAULT_CAMERA } from '../core/board/create'
import { subtract } from '../core/math/vec'
import { dispatch, duplicateFrame, maximize, minimize, setFrameView } from '../store/actions'
import { findFrame, useApp } from '../store/state'
import { FramePropertiesEditor } from './FramePropertiesEditor'
import ParameterSliders from './ParameterSliders'

const SMALL_BUTTON = 'px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded-sm transition-colors'
const BUTTON = 'flex-1 px-3 py-2 text-sm bg-bg-primary text-text-primary hover:bg-hover border border-border rounded-sm transition-colors'

export default function PropertiesPanel({ frame }: { frame: Frame }) {
  const { id, mode, view, camera } = frame
  const isMaximized = useApp(state => state.maximized?.id === id)
  const maximizedView = useApp(state => (state.maximized?.id === id ? state.maximized.view : null))
  // A frame inside a 3D frame is a part of its picture: it has no camera and no 2D form
  const isInside3D = useApp(state => findFrame(state, frame.parentId)?.mode === '3d')

  // The view that is on the screen
  const shown = maximizedView ?? view
  const hasCamera = mode === '3d' && !isInside3D
  const moveToOrigin = () => (hasCamera
    ? setFrameView(id, shown, { target: [0, 0, 0], position: subtract(camera.position, camera.target) })
    : setFrameView(id, { ...shown, x: 0, y: 0 }))
  const resetZoom = () => (hasCamera
    ? setFrameView(id, shown, DEFAULT_CAMERA)
    : setFrameView(id, { ...shown, zoom: isMaximized ? 50 : 1 }))

  return (
    <div className="h-full px-4 pt-4 pb-0 flex flex-col min-h-0">
      <div className="flex items-center justify-between mb-4 shrink-0">
        <h2 className="text-lg font-semibold text-text-primary">Frame Properties</h2>
        <div className="flex gap-1">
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

        <div className="pt-4 border-t border-border">
          <h3 className="text-sm font-medium text-text-secondary mb-2">View</h3>
          <div className="flex gap-2">
            <button onClick={moveToOrigin} className={BUTTON}>Move to Origin</button>
            <button onClick={resetZoom} className={BUTTON}>Reset Zoom</button>
          </div>
        </div>

        <ParameterSliders frame={frame} />
      </div>
    </div>
  )
}
