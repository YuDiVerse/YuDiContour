import { memo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { addFrame, select, setFrameView } from '../store/actions'
import { coordinateFrames } from '../store/coordinateFrames'
import { useApp } from '../store/state'
import type { CoordinateFrame, ViewportState } from '../types'
import LazyCanvas3D from './LazyCanvas3D'

interface Frame3DProps {
  id: string
  width: number
  height: number
  isDrawing: boolean
  onDrawingEnd: () => void
}

function insideOf(id: string, frames: CoordinateFrame[]): CoordinateFrame[] {
  return frames.filter(({ parentFrameId }) => parentFrameId === id).flatMap(frame => [frame, ...insideOf(frame.id, frames)])
}

/** A graphics card makes no larger pictures than this. A larger frame shows the picture enlarged. */
const LARGEST = 4096

/** The picture of a 3D frame with all frames inside it. It connects the old 3D view, which phase 6 replaces, to the state. */
export default memo(function Frame3D({ id, width, height, isDrawing, onDrawingEnd }: Frame3DProps) {
  const frame = useApp(state => coordinateFrames(state).find(one => one.id === id))
  const inside = useApp(useShallow(state => insideOf(id, coordinateFrames(state))))
  const selectedId = useApp(state => state.selectedId)
  const isMaximized = useApp(state => state.maximized?.id === id)
  if (!frame) return null

  const shrink = Math.min(1, LARGEST / Math.max(width, height))
  const isChildSelected = inside.some(child => child.id === selectedId)
  return (
    <div style={{ width: width * shrink, height: height * shrink, transform: shrink < 1 ? `scale(${1 / shrink})` : undefined, transformOrigin: '0 0' }}>
      <LazyCanvas3D
        viewport={frame.maximizedViewport ?? frame.viewport}
        onViewportChange={({ x, y, zoom, camera3D }: ViewportState) =>
          setFrameView(id, { x, y, zoom }, camera3D && { position: camera3D.position, target: camera3D.target })}
        width={width * shrink}
        height={height * shrink}
        frames={inside}
        allFrames={[frame, ...inside]}
        selectedFrameId={isChildSelected ? selectedId : null}
        // A click on the background is a click on the frame itself
        onFrameSelected={child => select(child ?? id)}
        isDrawing={isDrawing && (isMaximized || isChildSelected || selectedId === id)}
        onDrawingModeChange={isOn => { if (!isOn) onDrawingEnd() }}
        onFrameCreated={created => {
          addFrame(created)
          onDrawingEnd()
        }}
        defaultParentFrameId={isChildSelected ? selectedId : id}
      />
    </div>
  )
})
