import { currentZoom, fitAll, zoomBy } from '../../store/looking'
import { useApp } from '../../store/state'
import Icon from '../../ui/Icon'
import { pressTool, TOOLS, useOpenTool } from './tools'

/** For one press of a zoom button. */
const ZOOM_STEP = 1.25

/** The belt with the tools. On a phone it scrolls to the side. */
export default function Hotbar() {
  const open = useOpenTool()
  return (
    <div className="flex items-center gap-2 px-3 max-sm:px-1.5 py-2 border-t bg-panel overflow-x-auto [scrollbar-width:none]">
      <div role="toolbar" aria-label="Add to the board" className="flex gap-1.5 max-sm:gap-0.5 pt-1 mx-auto max-sm:w-full">
        {TOOLS.map(({ name, label, icon, help }, index) => (
          <button key={name} className="slot" aria-pressed={open === name} title={`${label}: ${help} (${index + 1})`} onClick={() => pressTool(name)}>
            <span className="absolute top-0.5 left-1 text-[0.6875rem] font-mono text-text-secondary pointer-coarse:hidden" aria-hidden="true">{index + 1}</span>
            <Icon name={icon} className="w-6.5 h-6.5" />
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** One digit after the point is not enough for a zoom of a millionth. */
const zoomText = (zoom: number) => (zoom >= 0.01 && zoom < 100 ? `${Math.round(100 * zoom).toLocaleString('en')}%` : `${zoom.toExponential(0).replace('e+', 'e')}×`)

/** How large everything is, in the corner of the board. */
export function ZoomButtons() {
  const zoom = useApp(state => currentZoom(state).zoom / (state.maximized ? 1 : 50))
  const canZoomIn = useApp(state => currentZoom(state).zoom < currentZoom(state).limits[1])
  const canZoomOut = useApp(state => currentZoom(state).zoom > currentZoom(state).limits[0])
  const isMaximized = useApp(state => state.maximized !== null)
  return (
    <div role="group" aria-label="Zoom" className="board-zoom ml-auto flex items-center gap-0.5 p-1 pointer-coarse:p-0 rounded-lg border bg-panel">
      <button className="key key-flat key-icon" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={!canZoomOut} aria-label="Zoom out" title="Zoom out (−)"><Icon name="minus" /></button>
      {!isMaximized && <span className="min-w-12 text-center text-xs font-mono text-text-secondary max-sm:hidden">{zoomText(zoom)}</span>}
      <button className="key key-flat key-icon" onClick={() => zoomBy(ZOOM_STEP)} disabled={!canZoomIn} aria-label="Zoom in" title="Zoom in (+)"><Icon name="plus" /></button>
      <button className="key key-flat key-icon" onClick={() => fitAll()} aria-label="Show everything" title="Show everything (0)"><Icon name="fit" /></button>
    </div>
  )
}
