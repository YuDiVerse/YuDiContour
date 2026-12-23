import type { ReactNode } from 'react'
import type { ThemeName } from '../store/theme'
import GridStepSelector from './GridStepSelector'

interface ToolbarProps {
  gridStep: number
  onGridStepChange: (step: number) => void
  zoom: number
  canZoomIn: boolean
  canZoomOut: boolean
  onZoomIn: () => void
  onZoomOut: () => void
  onZoomReset: () => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  onExport: () => void
  onImport: () => void
  onClear: () => void
  theme: ThemeName
  onThemeChange: (theme: ThemeName) => void
  isDrawing: boolean
  onDrawingToggle: () => void
}

interface ToolButtonProps {
  title: string
  onClick: () => void
  disabled?: boolean
  isActive?: boolean
  isDanger?: boolean
  /** The lines of the icon, in a square of 24 units */
  children: ReactNode
}

function ToolButton({ title, onClick, disabled, isActive, isDanger, children }: ToolButtonProps) {
  const look = isActive
    ? 'bg-primary text-white shadow-lg shadow-primary/50 hover:bg-blue-600'
    : `bg-bg-primary/50 border border-border/50 text-text-primary hover:shadow-md ${isDanger ? 'hover:bg-red-500/20 hover:border-red-500/50' : 'hover:bg-hover/50 hover:border-border'}`
  return (
    <button
      title={title}
      aria-label={title}
      aria-pressed={isActive}
      disabled={disabled}
      onClick={onClick}
      className={`px-3 py-2 rounded-lg transition-all duration-200 touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed ${look}`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
        {children}
      </svg>
    </button>
  )
}

/** One digit after the point is not enough for a zoom of a millionth. */
const zoomText = (zoom: number) => (zoom >= 0.1 && zoom < 1e4 ? zoom.toFixed(1) : zoom.toExponential(1).replace('e+', 'e'))

const Divider = () => <div className="w-px h-8 bg-border/50" />
const Lens = () => <><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35M8 11h6" /></>
const Tray = () => <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />

export default function Toolbar(props: ToolbarProps) {
  return (
    <div className="bg-panel-bg/95 backdrop-blur-md border border-border/50 rounded-xl shadow-2xl p-3 flex items-center gap-2">
      <GridStepSelector gridStep={props.gridStep} onGridStepChange={props.onGridStepChange} />
      <Divider />

      <div className="flex items-center gap-2">
        <ToolButton title="Zoom Out" onClick={props.onZoomOut} disabled={!props.canZoomOut}><Lens /></ToolButton>
        <span className="text-sm font-mono text-text-primary min-w-[4rem] text-center">{zoomText(props.zoom)}x</span>
        <ToolButton title="Zoom In" onClick={props.onZoomIn} disabled={!props.canZoomIn}><Lens /><path d="M11 8v6" /></ToolButton>
        <ToolButton title="Reset Zoom" onClick={props.onZoomReset}>
          <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M3 21v-5h5" />
        </ToolButton>
      </div>
      <Divider />

      <div className="flex items-center gap-2">
        <ToolButton title="Undo (Ctrl+Z)" onClick={props.onUndo} disabled={!props.canUndo}>
          <path d="M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4" />
        </ToolButton>
        <ToolButton title="Redo (Ctrl+Shift+Z)" onClick={props.onRedo} disabled={!props.canRedo}>
          <path d="M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h4" />
        </ToolButton>
      </div>
      <Divider />

      <div className="flex items-center gap-2">
        <ToolButton title="Export Board" onClick={props.onExport}><Tray /><path d="M7 10l5 5 5-5M12 15V3" /></ToolButton>
        <ToolButton title="Import Board" onClick={props.onImport}><Tray /><path d="M17 8l-5-5-5 5M12 3v12" /></ToolButton>
        <ToolButton title="Clear Board" onClick={props.onClear} isDanger>
          <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        </ToolButton>
      </div>
      <Divider />

      <ToolButton
        title={props.theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
        onClick={() => props.onThemeChange(props.theme === 'dark' ? 'light' : 'dark')}
      >
        {props.theme === 'dark'
          ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
          : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
      </ToolButton>
      <Divider />

      <ToolButton title="Draw Frame" onClick={props.onDrawingToggle} isActive={props.isDrawing}>
        <rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18M3 9h18" />
      </ToolButton>
    </div>
  )
}
