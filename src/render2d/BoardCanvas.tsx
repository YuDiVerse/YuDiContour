import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { Layout } from '../core/board/layout'
import type { Shown } from '../store/layout'
import { isPagePinched, onPagePinchChange } from '../utils/pageZoom'
import { startView } from './view'

interface BoardCanvasProps {
  shown: Shown
  isDrawing: boolean
  onDrawingEnd: () => void
  onLayout: (layout: Layout) => void
}

/** The elements for `startView`, which does the work. React only makes them once. */
export default function BoardCanvas({ shown, ...callbacks }: BoardCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const formulas = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLDivElement>(null)
  const latest = useRef(callbacks)
  useEffect(() => { latest.current = callbacks })
  const isPinched = useSyncExternalStore(onPagePinchChange, isPagePinched)

  useEffect(() => startView({ canvas: canvas.current!, formulas: formulas.current!, readout: readout.current! }, shown, {
    isDrawing: () => latest.current.isDrawing,
    endDrawing: () => latest.current.onDrawingEnd(),
    onLayout: layout => latest.current.onLayout(layout),
  }), [shown])

  return (
    <>
      <canvas ref={canvas} aria-label="Board" className="absolute inset-0 w-full h-full" style={{ touchAction: isPinched ? 'auto' : 'none' }} />
      <div ref={formulas} className="absolute inset-0 overflow-hidden pointer-events-none" />
      <div ref={readout} hidden className="absolute top-0 left-0 px-1.5 py-0.5 rounded-sm bg-panel-bg/90 border border-border text-xs font-mono text-text-primary whitespace-nowrap pointer-events-none" />
    </>
  )
}
