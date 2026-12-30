import { useLayoutEffect, useRef } from 'react'
import { UNIT_PIXELS } from '../../core/board/limits'
import { setCovered } from '../../store/area'
import { currentZoom, fitAll, zoomBy } from '../../store/looking'
import { useApp } from '../../store/state'
import Icon from '../../ui/Icon'
import { pressTool, TOOLS, useOpenTool } from './tools'

/** For one press of a zoom button. */
const ZOOM_STEP = 1.25
/** Between the dock and what is brought into view. */
const GAP = 10

/** Tells how much of the board the dock covers, so that new frames do not lie under it. */
function measure(dock: HTMLElement) {
  const board = dock.offsetParent as HTMLElement | null
  // Hidden while a form or the panel is open on a small screen
  if (!board || dock.offsetHeight === 0) return setCovered({ left: 0, bottom: 0 })
  const { left, right, top, width, height } = dock.getBoundingClientRect()
  const around = board.getBoundingClientRect()
  const isUpright = height > width
  const covered = { left: isUpright ? right - around.left + GAP : 0, bottom: isUpright || left > around.right ? 0 : around.bottom - top + GAP }
  setCovered(covered)
  board.style.setProperty('--dock', `${covered.bottom}px`)
}

/** The tools float over the lower end of the board. */
export default function Dock() {
  const open = useOpenTool()
  const dock = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = dock.current!
    const again = () => measure(element)
    again()
    const observer = new ResizeObserver(again)
    observer.observe(element)
    if (element.offsetParent) observer.observe(element.offsetParent)
    return () => {
      observer.disconnect()
      setCovered({ left: 0, bottom: 0 })
    }
  }, [])
  return (
    <div ref={dock} role="toolbar" aria-label="Add to the board" className="board-dock card">
      {TOOLS.map(({ name, label, icon, help }, index) => (
        <button key={name} className="slot" aria-pressed={open === name} title={`${label}: ${help} (${index + 1})`} onClick={() => pressTool(name)}>
          <Icon name={icon} className="w-5.5 h-5.5" />
          <span className="slot-name">{label}</span>
        </button>
      ))}
    </div>
  )
}

/** One digit after the point is not enough for a zoom of a millionth. */
const zoomText = (zoom: number) => (zoom >= 0.01 && zoom < 100 ? `${Math.round(100 * zoom).toLocaleString('en')}%` : `${zoom.toExponential(0).replace('e+', 'e')}×`)

/** How large everything is, in the corner of the board. With fingers one pinches, so there it is only the way back. */
export function ZoomButtons() {
  const zoom = useApp(state => currentZoom(state).zoom / UNIT_PIXELS)
  const canZoomIn = useApp(state => currentZoom(state).zoom < currentZoom(state).limits[1])
  const canZoomOut = useApp(state => currentZoom(state).zoom > currentZoom(state).limits[0])
  const isMaximized = useApp(state => state.maximized !== null)
  return (
    <div role="group" aria-label="Zoom" data-covers className="board-zoom card">
      <button className="key key-flat key-icon" onClick={() => zoomBy(ZOOM_STEP)} disabled={!canZoomIn} aria-label="Zoom in" title="Zoom in (+)"><Icon name="plus" /></button>
      {!isMaximized && <span className="py-0.5 text-center text-xs font-mono text-text-secondary">{zoomText(zoom)}</span>}
      <button className="key key-flat key-icon" onClick={() => zoomBy(1 / ZOOM_STEP)} disabled={!canZoomOut} aria-label="Zoom out" title="Zoom out (−)"><Icon name="minus" /></button>
      <button className="key key-flat key-icon" onClick={() => fitAll()} aria-label="Show everything" title="Show everything (0)"><Icon name="fit" /></button>
    </div>
  )
}
