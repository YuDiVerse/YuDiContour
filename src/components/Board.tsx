import { useCallback, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Layout } from '../core/board/layout'
import BoardCanvas from '../render2d/BoardCanvas'
import type { Shown } from '../store/layout'
import Frame3D from './Frame3D'

/** Where the picture of a 3D frame lies above the canvas. */
interface Box3D {
  id: string
  left: number
  top: number
  width: number
  height: number
  /** What the frames around it and the window leave of it */
  clipPath: string
}

/** The border of the frame stays free, so that the pointer can take it there. */
const INSET = 3
const SMALLEST = 12

function boxesOf({ frames }: Layout): Box3D[] {
  return frames.flatMap(({ frame, box: { min, max }, clip }) => {
    const [left, top, width, height] = [min[0] + INSET, min[1] + INSET, max[0] - min[0] - 2 * INSET, max[1] - min[1] - 2 * INSET]
    if (frame.mode !== '3d' || !clip || width < SMALLEST || height < SMALLEST) return []
    const cut = [clip.min[1] - top, left + width - clip.max[0], top + height - clip.max[1], clip.min[0] - left]
    return [{ id: frame.id, left, top, width, height, clipPath: `inset(${cut.map(value => `${Math.max(0, value)}px`).join(' ')})` }]
  })
}

const isSame = (a: Box3D[], b: Box3D[]) =>
  a.length === b.length && a.every((box, index) => (Object.keys(box) as (keyof Box3D)[]).every(key => box[key] === b[index][key]))

interface BoardProps {
  shown: Shown
  isDrawing: boolean
  onDrawingEnd: () => void
}

/** The board or the maximized 2D frame: the canvas, and above it the pictures of the 3D frames. */
export default function Board({ shown, isDrawing, onDrawingEnd }: BoardProps) {
  const [boxes, setBoxes] = useState<Box3D[]>([])
  const onLayout = useCallback((layout: Layout) => {
    const next = boxesOf(layout)
    // At once, so that the 3D pictures move together with the canvas. Without 3D frames React does nothing here
    flushSync(() => setBoxes(old => (isSame(old, next) ? old : next)))
  }, [])
  return (
    <div className="absolute inset-0 overflow-hidden bg-bg-primary select-none">
      <BoardCanvas shown={shown} isDrawing={isDrawing} onDrawingEnd={onDrawingEnd} onLayout={onLayout} />
      {boxes.map(({ id, width, height, ...style }) => (
        <div key={id} className="absolute" style={{ ...style, width, height }}>
          <Frame3D id={id} width={width} height={height} isDrawing={isDrawing} onDrawingEnd={onDrawingEnd} />
        </div>
      ))}
    </div>
  )
}
