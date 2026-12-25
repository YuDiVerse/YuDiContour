import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { PANEL_HEIGHT, PANEL_WIDTH, prefer, STANDARD_PREFERENCES, usePreferences } from '../../../store/preferences'
import { WIDE } from '../../../store/screen'
import { useMedia } from '../useMedia'

/** For one press of an arrow, in percent of the window. */
const STEP = 4

/** The edge of the panel. One drags it, or moves it with the arrows, and a double click gives the usual size back. */
export default function PanelGrip() {
  const isBeside = useMedia(WIDE, true)
  const name = isBeside ? 'panelWidth' : 'panelHeight'
  const [least, most] = isBeside ? PANEL_WIDTH : PANEL_HEIGHT
  const size = usePreferences(state => state[name])
  const start = useRef<{ at: number; size: number } | null>(null)

  const set = (next: number) => prefer({ [name]: Math.min(most, Math.max(least, Math.round(next * 10) / 10)) })
  // The panel is at the right or at the lower end, so it grows to the left and up
  const placeOf = ({ clientX, clientY }: PointerEvent) => (isBeside ? -100 * clientX / window.innerWidth : -100 * clientY / window.innerHeight)
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { [isBeside ? 'ArrowLeft' : 'ArrowUp']: size + STEP, [isBeside ? 'ArrowRight' : 'ArrowDown']: size - STEP, Home: least, End: most }[event.key]
    if (to === undefined) return
    event.preventDefault()
    set(to)
  }
  return (
    <div
      role="separator" tabIndex={0} aria-label={isBeside ? 'Width of the panel' : 'Height of the panel'} aria-orientation={isBeside ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(size)} aria-valuemin={least} aria-valuemax={most} title="Drag to change the size. Double click for the usual one"
      className="panel-grip"
      onKeyDown={onKeyDown}
      onDoubleClick={() => set(STANDARD_PREFERENCES[name])}
      onPointerDown={event => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { at: placeOf(event), size }
      }}
      onPointerMove={event => { if (start.current) set(start.current.size + placeOf(event) - start.current.at) }}
      onPointerUp={() => { start.current = null }}
      onPointerCancel={() => { start.current = null }}
    />
  )
}
