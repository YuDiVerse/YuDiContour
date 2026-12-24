import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { isPagePinched, onPagePinchChange } from './pageZoom'
import { startView } from './view'

/** The elements for `startView`, which does the work. React only makes them once. The children are at the selected frame. */
export default function BoardCanvas({ describedBy, children }: { describedBy: string; children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const formulas = useRef<HTMLDivElement>(null)
  const readout = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const isPinched = useSyncExternalStore(onPagePinchChange, isPagePinched)

  useEffect(() => startView({ canvas: canvas.current!, formulas: formulas.current!, readout: readout.current!, tools: tools.current! }), [])

  return (
    <>
      <canvas
        ref={canvas}
        tabIndex={0}
        role="application"
        aria-label="Board"
        aria-describedby={describedBy}
        className="board-canvas absolute inset-0 w-full h-full"
        style={{ touchAction: isPinched ? 'auto' : 'none' }}
      />
      <div ref={formulas} className="absolute inset-0 overflow-hidden pointer-events-none" />
      <div ref={readout} hidden className="absolute top-0 left-0 px-1.5 py-0.5 rounded-sm bg-panel border border-line text-xs font-mono text-text-primary whitespace-nowrap pointer-events-none" />
      <div ref={tools} className="absolute top-0 left-0" style={{ visibility: 'hidden' }}>{children}</div>
    </>
  )
}
