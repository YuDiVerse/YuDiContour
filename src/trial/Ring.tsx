import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { Path } from '../core/formula/row'
import Icon from '../ui/Icon'
import { Latex } from './Latex'
import { entryAt, FAR, HALF, placeOf, RADIUS, RING, type Entry, type Group } from './directions'

export interface RingState {
  middle: readonly [number, number]
  /** The second ring. */
  group: Group | null
  /** The button or the finger is still down, and the way it goes chooses. */
  isHeld: boolean
  /** Where it went down. At the border of the window this is not the middle. */
  origin: readonly [number, number]
  hot: number | null
  /** The keys chose to open it, so they go on in it. After a click they still write. */
  hasKeys: boolean
  /** The sign that was clicked. */
  on: { path: Path; at: number } | null
}

export const entriesOf = ({ group }: RingState): readonly (Group | Entry)[] => group?.entries ?? RING

interface RingProps {
  ring: RingState
  onChoose: (index: number) => void
  onHot: (index: number | null) => void
  /** To the first ring, or away. */
  onBack: () => void
  /** A click in the middle, where one sees what was clicked. */
  onMiddle: () => void
  onClose: () => void
}

/** From the middle to the border of the ring. */
const REACH = FAR + 5
/** The middle is open, so that the formula stays visible there. */
const HOLE = RADIUS - HALF - 7

/** The ring of tools. The directions count and not the circles, so nobody has to hit one exactly. */
export default function Ring({ ring, onChoose, onHot, onBack, onMiddle, onClose }: RingProps) {
  const { middle: [x, y], group, isHeld, hot, hasKeys } = ring
  const entries = entriesOf(ring)
  const menu = useRef<HTMLDivElement>(null)
  const isDown = useRef(false)

  // While the button is held, the formula has the pointer and the keys
  useEffect(() => {
    if (!isHeld && hasKeys) menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus({ preventScroll: true })
  }, [isHeld, hasKeys, group])

  const directionOf = ({ clientX, clientY }: PointerEvent) => ({ far: Math.hypot(clientX - x, clientY - y), index: entryAt(clientX - x, clientY - y, entries.length) })

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event
    const items = [...menu.current!.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const at = items.indexOf(document.activeElement as HTMLElement)
    const by = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0
    if (by) items[(at + by + items.length) % items.length].focus()
    else if (/^[1-8]$/.test(key) && entries[Number(key) - 1]) onChoose(Number(key) - 1)
    else if (key === 'Escape' || key === 'Backspace') onBack()
    else if (key === 'Tab') onClose()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      className="fixed inset-0 z-20 touch-none select-none"
      onContextMenu={event => event.preventDefault()}
      onPointerDown={event => {
        // The keys stay where they are
        event.preventDefault()
        isDown.current = true
      }}
      onPointerMove={event => { if (!isHeld && event.pointerType !== 'touch') onHot(directionOf(event).index) }}
      onPointerUp={event => {
        // The end of the press that opened the ring is not a choice
        if (!isDown.current) return
        isDown.current = false
        const { far, index } = directionOf(event)
        if (far > FAR + 12) onClose()
        else if (index === null) onMiddle()
        else onChoose(index)
      }}
    >
      <div
        ref={menu}
        role="menu"
        tabIndex={-1}
        aria-label={group ? group.name : 'Tools'}
        onKeyDown={onKeyDown}
        className="absolute rounded-full shadow-(--float)"
        style={{ background: `radial-gradient(circle, transparent ${HOLE - 1}px, var(--color-panel) ${HOLE}px)`, left: x - REACH, top: y - REACH, width: 2 * REACH, height: 2 * REACH }}
      >
        {entries.map((entry, index) => {
          const [right, down] = placeOf(index, entries.length)
          const isHot = hot === index
          return (
            <button
              key={entry.name}
              role="menuitem"
              aria-haspopup={'entries' in entry ? 'menu' : undefined}
              // Only the keyboard and screen readers click. The pointer chooses by its direction
              onClick={event => { if (event.detail === 0) onChoose(index) }}
              onFocus={() => onHot(index)}
              className={`absolute flex flex-col items-center justify-center gap-0.5 rounded-full ${isHot ? 'bg-primary text-on-primary' : 'bg-raised text-text-primary'}`}
              style={{ left: REACH + right - HALF, top: REACH + down - HALF, width: 2 * HALF, height: 2 * HALF }}
            >
              <Latex latex={entry.latex} size={group ? 21 : 18} />
              {group ? <span className="sr-only">{entry.name}</span> : <span className="text-[0.625rem] leading-tight font-medium text-center">{entry.name}</span>}
            </button>
          )
        })}
      </div>
      {group && (
        <div className="absolute flex justify-center text-xs pointer-events-none" style={{ left: x - HOLE, top: y + 24, width: 2 * HOLE }}>
          <span className="flex items-center gap-1 max-w-24 px-2 py-0.5 rounded-full bg-raised text-text-primary text-center leading-tight">{hot === null ? <><Icon name="back" className="w-3 h-3" />Back</> : entries[hot]?.name}</span>
        </div>
      )}
    </div>
  )
}
