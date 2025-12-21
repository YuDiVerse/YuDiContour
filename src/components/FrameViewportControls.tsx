import type { CoordinateFrame, ViewportState } from '../types'
import { moveCameraToOrigin, resetViewportZoom } from '../utils/viewportControls3D'
import { getFrameType } from '../utils/frameTypeUtils'

interface FrameViewportControlsProps {
  selectedFrame: CoordinateFrame
  allFrames: CoordinateFrame[]
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
}

export function FrameViewportControls({
  selectedFrame,
  allFrames,
  onFrameViewportChange,
}: FrameViewportControlsProps) {
  const frameType = getFrameType(selectedFrame, allFrames)

  // 3D Viewport Controls - Only for 3D viewport frames
  if (frameType === '3d-viewport' && selectedFrame.viewport.camera3D && onFrameViewportChange) {
    return (
      <div className="mb-4 flex-shrink-0">
        <label className="block text-sm font-medium text-text-secondary mb-2">
          Viewport Controls
        </label>
        <div className="flex gap-2">
          <button
            onClick={() => {
              if (!selectedFrame.viewport.camera3D) return
              const updatedCamera = moveCameraToOrigin(selectedFrame, selectedFrame.viewport.camera3D)
              onFrameViewportChange(selectedFrame.id, {
                ...selectedFrame.viewport,
                camera3D: updatedCamera,
              })
            }}
            className="flex-1 px-3 py-2 text-sm font-medium bg-bg-primary text-text-primary hover:bg-bg-secondary border border-border rounded transition-colors"
            title="Move camera to frame origin"
          >
            Move to Origin
          </button>
          <button
            onClick={() => {
              const updatedViewport = resetViewportZoom(selectedFrame, selectedFrame.viewport)
              onFrameViewportChange(selectedFrame.id, updatedViewport)
            }}
            className="flex-1 px-3 py-2 text-sm font-medium bg-bg-primary text-text-primary hover:bg-bg-secondary border border-border rounded transition-colors"
            title="Reset zoom to default (1.0)"
          >
            Reset Zoom
          </button>
        </div>
      </div>
    )
  }

  // 2D Viewport Controls
  if (onFrameViewportChange) {
    return (
      <div className="pt-4 border-t border-border">
        <label className="block text-sm font-medium text-text-secondary mb-2">
          Viewport
        </label>
        <div className="flex gap-2">
          <div
            onClick={(e) => {
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur()
              }
              e.currentTarget.blur()
              
              if (selectedFrame && onFrameViewportChange) {
                onFrameViewportChange(selectedFrame.id, {
                  ...selectedFrame.viewport,
                  x: 0,
                  y: 0,
                })
              }
            }}
            onMouseDown={(e) => {
              e.currentTarget.classList.add('active-touch')
            }}
            onMouseUp={(e) => {
              e.currentTarget.classList.remove('active-touch')
              e.currentTarget.blur()
            }}
            onMouseLeave={(e) => {
              e.currentTarget.classList.remove('active-touch')
              e.currentTarget.blur()
            }}
            onTouchEnd={(e) => {
              e.currentTarget.blur()
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur()
              }
            }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-bg-primary border border-border rounded-lg text-text-primary hover:bg-hover transition-colors text-sm touch-manipulation cursor-pointer select-none"
            style={{ WebkitTapHighlightColor: 'transparent' }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.currentTarget.blur()
                if (selectedFrame && onFrameViewportChange) {
                  onFrameViewportChange(selectedFrame.id, {
                    ...selectedFrame.viewport,
                    x: 0,
                    y: 0,
                  })
                }
              }
            }}
            title="Move to frame origin"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M12 2v20M2 12h20" />
            </svg>
            <span>Move to Origin</span>
          </div>
          <div
            onClick={(e) => {
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur()
              }
              e.currentTarget.blur()
              
              if (selectedFrame && onFrameViewportChange) {
                onFrameViewportChange(selectedFrame.id, {
                  ...selectedFrame.viewport,
                  zoom: 1.0,
                })
              }
            }}
            onMouseDown={(e) => {
              e.currentTarget.classList.add('active-touch')
            }}
            onMouseUp={(e) => {
              e.currentTarget.classList.remove('active-touch')
              e.currentTarget.blur()
            }}
            onMouseLeave={(e) => {
              e.currentTarget.classList.remove('active-touch')
              e.currentTarget.blur()
            }}
            onTouchEnd={(e) => {
              e.currentTarget.blur()
              if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur()
              }
            }}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-bg-primary border border-border rounded-lg text-text-primary hover:bg-hover transition-colors text-sm touch-manipulation cursor-pointer select-none"
            style={{ WebkitTapHighlightColor: 'transparent' }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                e.currentTarget.blur()
                if (selectedFrame && onFrameViewportChange) {
                  onFrameViewportChange(selectedFrame.id, {
                    ...selectedFrame.viewport,
                    zoom: 1.0,
                  })
                }
              }
            }}
            title="Reset zoom to default"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
              <path d="M3 21v-5h5" />
            </svg>
            <span>Reset Zoom</span>
          </div>
        </div>
      </div>
    )
  }

  return null
}

