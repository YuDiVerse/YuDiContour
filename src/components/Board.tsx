import BoardCanvas from '../render2d/BoardCanvas'
import type { Shown } from '../store/layout'

interface BoardProps {
  shown: Shown
  isDrawing: boolean
  onDrawingEnd: () => void
}

/** The board or the maximized frame. */
export default function Board(props: BoardProps) {
  return (
    <div className="absolute inset-0 overflow-hidden bg-bg-primary select-none">
      <BoardCanvas {...props} />
    </div>
  )
}
