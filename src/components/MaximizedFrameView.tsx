import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { minimize } from '../store/actions'
import { findFrame, useApp } from '../store/state'
import Board from './Board'
import Frame3D from './Frame3D'

interface MaximizedFrameViewProps {
  isDrawing: boolean
  onDrawingEnd: () => void
}

/** The frame that fills the window, or nothing. */
export default function MaximizedFrameView(props: MaximizedFrameViewProps) {
  const id = useApp(state => state.maximized?.id)
  const mode = useApp(state => findFrame(state, state.maximized?.id ?? null)?.mode)
  return id === undefined || mode === undefined ? null : <Window key={id} id={id} mode={mode} {...props} />
}

function Window({ id, mode, isDrawing, onDrawingEnd }: MaximizedFrameViewProps & { id: string; mode: '2d' | '3d' }) {
  const area = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useLayoutEffect(() => {
    const measure = () => {
      const { width, height } = area.current!.getBoundingClientRect()
      setSize(old => (old.width === width && old.height === height ? old : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'F11' && event.key !== 'Escape') return
      event.preventDefault()
      minimize()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs" onClick={minimize} />
      <div className="relative w-full h-full max-w-[95vw] max-h-[95vh] bg-bg-primary border-2 border-border rounded-lg shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-4 py-2 bg-panel-bg border-b border-border">
          <span className="text-sm font-medium text-text-primary">{mode === '2d' ? '2D Frame' : '3D Frame'}</span>
          <button
            onClick={minimize}
            className="px-3 py-1 text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-hover/50 rounded-sm transition-colors"
            title="Minimize (F11 or Esc)"
          >
            Minimize
          </button>
        </div>
        <div ref={area} className="flex-1 relative overflow-hidden">
          {mode === '2d'
            ? <Board shown="maximized" isDrawing={isDrawing} onDrawingEnd={onDrawingEnd} />
            : size.width > 0 && size.height > 0 && <Frame3D id={id} {...size} isDrawing={isDrawing} onDrawingEnd={onDrawingEnd} />}
        </div>
      </div>
    </div>
  )
}
