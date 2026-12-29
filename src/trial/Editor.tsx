import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { insertShape, leave, moveTo, nextEmpty, remove, rowAt, select, selectionOf, step, stepUpDown, type, type Editing } from '../core/formula/edit'
import { latexOf } from '../core/formula/latex'
import { isOperator, rowOf, treeOf, type Atom, type Path, type Row } from '../core/formula/row'
import type { Tree } from '../core/formula/tree'
import { mathElement, pathOf, UNITS } from '../text/page'
import Icon from '../ui/Icon'
import { dragLoose, dragPart, grabbed, layAside, placeText, putAtCursor, putDown, reduce, rowWith, startDesk, widened, type Action, type Drag, type Grab, type Target } from './desk'
import { formulaAt, Latex, OutlinePicture, useFormula } from './Latex'
import { boxOf, boxOfSome, cursorBox, distance, isMarkOf, markedLatex, middleOf, nearestPlace, nearestStop, signAt, type Box, type Picture } from './picture'
import Ring, { entriesOf, type RingState } from './Ring'
import { entryAt, FAR, middleFor } from './directions'
import type { Input, Way } from './tasks'

/** Letters of the formula in pixels. A long formula gets smaller. */
const LARGEST = 52
const LOOSE = 34
const LONG_PRESS_MS = 420
/** So far a finger or a hand trembles without meaning a drag. */
const STILL = { mouse: 5, pen: 8, touch: 11 } as Record<string, number>
/** So near a piece goes into the formula. */
const SNAP = { mouse: 40, pen: 44, touch: 52 } as Record<string, number>
/** So far above a finger one sees the piece. */
const LIFT = { touch: 54, pen: 20 } as Record<string, number>
/** Always in the hidden field, so that the keyboard of a phone has something to delete. */
const KEPT = '\u200b\u200b'

type Point = readonly [number, number]
interface Sign { path: Path; at: number }
interface Press { id: number; kind: string; start: Point; client: Point; looseId: number | null; sign: Sign | null; timer: number }
interface Carry extends Drag {
  /** Where it is: the middle of its line, a little behind its left end. */
  at: Point
  /** From there to the pointer. */
  grip: Point
  /** Where the hand took it. */
  start: Point
  place: Target | null
  /** So far above the finger one sees the piece. It aims where the finger is, because the height counts. */
  lift: number
  /** The formula without the piece. All places are measured there, so the live picture cannot change them. */
  rests: Picture | null
  /** The formula does not get larger or smaller on the way. */
  left: number
  size: number
}
/** So near to where it was taken a piece is still at home, in letters. */
const HOME = 0.4
/** So near to its place a piece jumps into it. */
const SNAPPED = 0.6
/** So far behind its left end a piece aims, in letters. */
const AIM = 0.3
const NONE: ReadonlySet<Atom> = new Set()

/** What is there at once, when MathJax has all it needs. */
function pictureOf(row: Row): Picture | null {
  const { latex, read } = markedLatex(row)
  const formula = formulaAt(latex)
  return formula && !('problem' in formula) ? read(formula) : null
}

interface EditorProps {
  way: Exclude<Way, 'mathlive'>
  start: Row
  onChange: (tree: Tree, wrong: number) => void
  onInput: (input: Input) => void
}

const write = (editing: Editing, letters: string) => [...letters].reduce((next, character) => (character === ' ' ? leave(next) : character === '\\' ? next : type(next, character)), editing)

/**
 * A state that the next event sees at once. The browser can send two moves before React has drawn the first one, and a quick
 * hand would lose its way in the ring.
 */
function useLive<T>(start: T) {
  const [shown, setShown] = useState(start)
  const live = useRef(start)
  const set = (next: T) => {
    live.current = next
    setShown(next)
  }
  return [shown, live, set] as const
}

export default function Editor({ way, start, onChange, onInput }: EditorProps) {
  const [steps, act] = useReducer(reduce, start, startDesk)
  const { desk: { editing, loose }, wrong } = steps
  const [ring, liveRing, setRing] = useLive<RingState | null>(null)
  const [carry, liveCarry, setCarry] = useLive<Carry | null>(null)
  const [hover, setHover] = useState<Grab | null>(null)
  const [hasKeys, setHasKeys] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [room, setRoom] = useState<Point>([800, 420])
  const desk = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const press = useRef<Press | null>(null)
  /** A word that the keyboard has not ended yet: from where it is written, without the first `used` letters, and what it became. */
  const composed = useRef<{ before: Editing; used: number; now: Editing; letters: string } | null>(null)
  const lastTap = useRef<{ at: Point; row: Row } | null>(null)

  const [hasRing, canType] = [way !== 'typing', way !== 'ring']
  const reading = useMemo(() => treeOf(editing.row), [editing.row])
  useEffect(() => onChange(reading.tree, wrong), [reading, wrong, onChange])

  // Before the first picture. Later the formula would jump, and a quick hand would take the letter beside the right one
  useLayoutEffect(() => {
    setRoom([desk.current!.clientWidth, desk.current!.clientHeight])
    const seen = new ResizeObserver(([{ contentRect: { width, height } }]) => setRoom([width, height]))
    seen.observe(desk.current!)
    field.current?.focus({ preventScroll: true })
    return () => seen.disconnect()
  }, [])

  // While a piece is on its way one sees what would come out
  const { row: shown, mine } = useMemo(() => (!carry ? { row: editing.row, mine: NONE } : carry.place ? rowWith(carry, carry.place) : { row: carry.row, mine: NONE }), [carry, editing.row])
  const marked = useMemo(() => markedLatex(shown), [shown])
  const formula = useFormula(marked.latex)
  const picture = useMemo(() => (formula && !('problem' in formula) ? marked.read(formula) : null), [formula, marked])
  const fitting = picture ? Math.min(LARGEST, (room[0] - 48) / Math.max(1, picture.width), (0.7 * room[1]) / Math.max(1, picture.bottom - picture.top)) : LARGEST
  // The left end and the base line stay where they are while somebody writes
  const size = carry?.size ?? fitting
  const [left, base] = [carry?.left ?? Math.max(24, Math.min(0.14 * room[0], room[0] - 24 - (picture?.width ?? 0) * size)), Math.round(0.42 * room[1])]
  const toFormula = ([x, y]: Point): Point => [(x - left) / size, (y - base) / size]
  const inDesk = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const box = desk.current!.getBoundingClientRect()
    return [clientX - box.left, clientY - box.top]
  }
  const styleOf = (box: Box, by = 0) => ({ left: left + box.left * size - by, top: base + box.top * size - by, width: (box.right - box.left) * size + 2 * by, height: (box.bottom - box.top) * size + 2 * by })

  /** Every change goes through here. A piece in the hand knows its places in the formula as it is, so nothing changes until it is down. */
  function change(action: Action) {
    if (liveCarry.current) return
    // A long press would go on with the formula as it was when it began
    clearTimeout(press.current?.timer)
    act(action)
  }
  const edit = (to: Editing, isRemoving = false) => change({ does: 'edit', to, isRemoving })
  const focusField = () => field.current?.focus({ preventScroll: true })

  // ---- The ring

  /** On a sign it changes this sign, beside one it goes on there, and far from all of them at the cursor. */
  function aim(point: Point, kind: string): Sign | null {
    if (!picture) return null
    const at = toFormula(point)
    const hit = signAt(picture, ...at, (kind === 'mouse' ? 5 : 14) / size)
    if (!hit) {
      const stop = nearestStop(picture, editing.row, ...at)
      if (distance(cursorBox(picture, editing.row, stop.path, stop.at), ...at) < 0.6) edit(moveTo(editing, stop.path, stop.at))
      return null
    }
    if (hit.isEmpty) {
      edit(moveTo(editing, hit.path, hit.at))
      return null
    }
    const selection = selectionOf(editing)
    const box = selection && boxOf(picture, selection)
    if (!box || distance(box, ...at) > 0) edit(widened(moveTo(editing, hit.path, hit.at), reading, hit.path, hit.at) ?? editing)
    return hit
  }
  const openRing = (client: Point, isHeld: boolean, on: Sign | null = null, hasKeys = false) => setRing({ middle: middleFor(client, window.innerWidth, window.innerHeight), origin: client, group: null, isHeld, hot: null, on, hasKeys: hasKeys || !canType })
  /** A click in the middle of the ring takes more of the formula, and closes the ring when there is no more. */
  function widen() {
    if (ring?.group) return setRing({ ...ring, group: null, hot: null })
    const wider = ring?.on ? widened(editing, reading, ring.on.path, ring.on.at) : null
    if (wider) edit(wider)
    else cancel()
  }

  function openRingAtCursor() {
    if (!picture) return
    const box = cursorBox(picture, editing.row, editing.cursor.path, editing.cursor.at)
    const edge = desk.current!.getBoundingClientRect()
    openRing([edge.left + left + box.left * size, edge.top + base + box.bottom * size], false, null, true)
  }
  function choose(from: RingState, index: number) {
    const entry = entriesOf(from)[index]
    if (!entry) return
    if ('entries' in entry) return setRing({ ...from, group: entry, isHeld: false, hot: null })
    setRing(null)
    focusField()
    edit(entry.does(editing), true)
  }

  // ---- Pointer

  /** With the pointer at this point. */
  function carriedTo(point: Point, kind: string, { grip, ...carry }: Omit<Carry, 'at' | 'place' | 'lift'>): Carry {
    const at: Point = [point[0] - grip[0], point[1] - grip[1]]
    const rests = carry.rests ?? pictureOf(carry.row)
    const isHome = carry.home !== null && Math.hypot(point[0] - carry.start[0], point[1] - carry.start[1]) < HOME * carry.size
    return { ...carry, grip, at, rests, lift: LIFT[kind] ?? 0, place: isHome ? 'home' : rests && nearestPlace(rests, carry.row, carry.places, ...toFormula(at), (SNAP[kind] ?? SNAP.mouse) / size) }
  }
  /** How far the middle of a piece is behind the point where it aims. */
  const behind = (piece: Tree) => Math.max(0, (pictureOf(rowOf(piece))?.width ?? 0) / 2 - AIM) * size
  /** Where in the piece the hand took it. */
  function gripOf({ span }: Grab, from: Point): Point {
    const box = picture && boxOf(picture, span)
    if (!box) return [0, 0]
    const isSigned = span.to - span.from > 1 && isOperator(rowAt(editing.row, span.path)[span.from])
    return [from[0] - left - (box.left + Math.min((box.right - box.left) / 2, AIM)) * size, from[1] - base - middleOf(picture, editing.row, span.path, span.from + (isSigned ? 1 : 0)) * size]
  }

  function onPointerDown(event: ReactPointerEvent) {
    const { pointerType: kind, pointerId, button } = event
    if (press.current || liveRing.current) return
    onInput(kind === 'touch' || kind === 'pen' ? kind : 'mouse')
    const [point, client]: Point[] = [inDesk(event), [event.clientX, event.clientY]]
    if ((event.target as Element).closest('[data-own-click]')) return
    if (button !== 0 && button !== 2) return
    // A press must not take the focus from the hidden field
    event.preventDefault()
    desk.current!.setPointerCapture(pointerId)
    setHover(null)
    const looseId = Number((event.target as Element).closest('[data-loose]')?.getAttribute('data-loose') ?? NaN)
    const isLoose = !Number.isNaN(looseId)
    const sign = picture && !isLoose ? signAt(picture, ...toFormula(point), (kind === 'mouse' ? 5 : 14) / size) : null
    const canDrag = isLoose || (sign !== null && !sign.isEmpty)
    // On a sign the press can become a drag, so there the ring waits for the end of the click
    const isRing = hasRing && (button === 2 || event.ctrlKey || !canDrag)
    const open = () => openRing(client, true, aim(point, kind))
    press.current = { id: pointerId, kind, start: point, client, looseId: isLoose ? looseId : null, sign, timer: 0 }
    if (isRing) open()
    else if (button === 2) press.current = null
    else if (hasRing) press.current.timer = window.setTimeout(open, LONG_PRESS_MS)
  }

  function onPointerMove(event: ReactPointerEvent) {
    const ring = liveRing.current
    const carry = liveCarry.current
    const { pointerType: kind } = event
    const point = inDesk(event)
    const pressed = press.current
    if (!pressed) {
      if (kind === 'touch' || !hasRing || !picture || ring) return
      const hit = signAt(picture, ...toFormula(point), 4 / size)
      setHover(hit && !hit.isEmpty ? grabbed(editing, reading, hit.path, hit.at) : null)
      return
    }
    if (event.pointerId !== pressed.id) return
    if (ring) {
      const [right, down] = [event.clientX - ring.origin[0], event.clientY - ring.origin[1]]
      const hot = entryAt(right, down, entriesOf(ring).length)
      const entry = hot === null ? null : entriesOf(ring)[hot]
      // Past a group its ring opens where the hand is, so one can go on without waiting
      if (entry && 'entries' in entry && Math.hypot(right, down) > FAR - 20) {
        const client: Point = [event.clientX, event.clientY]
        setRing({ ...ring, middle: middleFor(client, window.innerWidth, window.innerHeight), origin: client, group: entry, isHeld: true, hot: null })
      } else if (hot !== ring.hot) setRing({ ...ring, hot })
      return
    }
    if (!carry) {
      if (Math.hypot(point[0] - pressed.start[0], point[1] - pressed.start[1]) < (STILL[kind] ?? 5)) return
      clearTimeout(pressed.timer)
      const piece = loose.find(({ id }) => id === pressed.looseId)
      const frame = { rests: null, left, size, start: pressed.start }
      if (piece) return setCarry(carriedTo(point, kind, { ...dragLoose(reading, piece), ...frame, grip: [pressed.start[0] - piece.x + behind(piece.tree), pressed.start[1] - piece.y] }))
      const from = toFormula(pressed.start)
      if (!hasRing) {
        // Selects as in a line of text
        if (!picture) return
        const [first, last] = [nearestStop(picture, editing.row, ...from), nearestStop(picture, editing.row, ...toFormula(point))]
        if (JSON.stringify(first.path) === JSON.stringify(last.path)) edit(select(editing, { path: first.path, from: first.at, to: last.at }))
        return
      }
      const grab = pressed.sign && grabbed(editing, reading, pressed.sign.path, pressed.sign.at)
      if (grab) setCarry(carriedTo(point, kind, { ...dragPart(editing.row, reading, grab), ...frame, grip: gripOf(grab, pressed.start) }))
      return
    }
    setCarry(carriedTo(point, kind, carry))
  }

  function tap(point: Point, client: Point, kind: string) {
    if (!picture) return
    if (hasRing) return openRing(client, false, aim(point, kind))
    const at = toFormula(point)
    const hit = signAt(picture, ...at, (kind === 'mouse' ? 4 : 12) / size)
    const last = lastTap.current
    lastTap.current = { at: point, row: editing.row }
    if (hit?.isEmpty) return edit(moveTo(editing, hit.path, hit.at))
    const isAgain = last?.row === editing.row && Math.hypot(point[0] - last.at[0], point[1] - last.at[1]) < 14
    const wider = hit && isAgain ? widened(editing, reading, hit.path, hit.at) : null
    if (wider) return edit(wider)
    const { path, at: index } = nearestStop(picture, editing.row, ...at)
    edit(moveTo(editing, path, index))
  }

  function onPointerUp(event: ReactPointerEvent) {
    const ring = liveRing.current
    const carry = liveCarry.current
    const pressed = press.current
    if (!pressed || event.pointerId !== pressed.id) return
    press.current = null
    clearTimeout(pressed.timer)
    if (ring) {
      if (ring.hot === null) setRing({ ...ring, isHeld: false })
      else choose(ring, ring.hot)
      return
    }
    if (carry) {
      // It stays where one has seen it, with all of it on the desk
      const half = ((pictureOf(rowOf(carry.piece))?.width ?? 0) / 2) * LOOSE + 16
      const [x, y] = [Math.max(half, Math.min(room[0] - half - 40, carry.at[0] + behind(carry.piece))), Math.max(30, Math.min(room[1] - 30, carry.at[1] - carry.lift))]
      setCarry(null)
      change({ does: 'lay', desk: putDown({ editing, loose }, carry, carry.place, x, y), drag: carry, isPlaced: carry.place !== null })
      focusField()
      return
    }
    const piece = loose.find(({ id }) => id === pressed.looseId)
    if (piece) change({ does: 'lay', desk: putAtCursor({ editing, loose }, piece) })
    else if (Math.hypot(inDesk(event)[0] - pressed.start[0], inDesk(event)[1] - pressed.start[1]) < (STILL[pressed.kind] ?? 5)) tap(pressed.start, pressed.client, pressed.kind)
    focusField()
  }

  function cancel() {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
    setCarry(null)
    setRing(null)
    focusField()
  }

  // ---- Keys

  /** Who writes while the button is down did not mean a click. */
  function forgetPress() {
    if (!press.current || liveRing.current || liveCarry.current) return
    clearTimeout(press.current.timer)
    press.current = null
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key, shiftKey } = event
    if (event.nativeEvent.isComposing) return
    if (liveCarry.current && key !== 'Escape') return event.preventDefault()
    const isCommand = event.ctrlKey || event.metaKey
    const does = ((): (() => void) | null => {
      if (key === 'Escape' && (carry || ring)) return cancel
      // Who writes on does not want the ring
      if (ring && !ring.isHeld && !['Shift', 'Control', 'Alt', 'Meta'].includes(key)) setRing(null)
      if (isCommand && !event.altKey) {
        switch (key.toLowerCase()) {
          case 'z': return () => change({ does: shiftKey ? 'redo' : 'undo' })
          case 'y': return () => change({ does: 'redo' })
          case 'a': return () => edit(select(editing, { path: [], from: 0, to: editing.row.length }))
          case 'x': return () => {
            const next = layAside({ editing, loose }, left + 40 + 130 * (loose.length % 4), 0.8 * room[1])
            if (next) change({ does: 'lay', desk: next })
          }
          default: return null
        }
      }
      switch (key) {
        case 'ArrowLeft': return () => edit(step(editing, -1, shiftKey))
        case 'ArrowRight': return () => edit(step(editing, 1, shiftKey))
        case 'ArrowUp': return () => edit(stepUpDown(editing, -1))
        case 'ArrowDown': return () => edit(stepUpDown(editing, 1))
        case 'Home': return () => edit(moveTo(editing, [], 0))
        case 'End': return () => edit(moveTo(editing, [], editing.row.length))
        case 'Backspace': return () => edit(remove(editing), true)
        case 'Delete': return () => edit(remove(editing, 1), true)
        case ' ': return () => edit(leave(editing))
        case 'Tab': {
          // Without an empty place the key leaves the field, as everywhere
          const next = nextEmpty(editing, shiftKey ? -1 : 1)
          return next && (() => edit(next))
        }
        case 'ContextMenu': case '\\': return hasRing ? openRingAtCursor : null
        case 'F10': return hasRing && shiftKey ? openRingAtCursor : null
        default: return null
      }
    })()
    if (!does) return
    event.preventDefault()
    onInput('keyboard')
    forgetPress()
    does()
  }

  /** Letters come from here and not from the keys, because the keyboard of a phone and keys with accents only say what they wrote. */
  function readField(isComposing: boolean) {
    const written = field.current!
    const text = written.value
    if (!isComposing) {
      written.value = KEPT
      written.setSelectionRange(KEPT.length, KEPT.length)
    }
    const word = composed.current
    if (!isComposing) composed.current = null
    if (liveCarry.current) return
    if (liveRing.current && !liveRing.current.isHeld) setRing(null)
    if (text.length < KEPT.length) return edit(remove(editing), true)
    if (!canType) return
    const letters = text.replaceAll('\u200b', '')
    // The keyboard of a phone can hold back a word until it ends. It is shown letter by letter, each time again from where it began
    if (word?.letters === letters) return
    // Or from the cursor, when somebody moved it in the middle of the word
    const { before, used } = !word ? { before: editing, used: 0 } : word.now === editing ? word : { before: editing, used: word.letters.length }
    const now = letters.length < used ? remove(editing) : write(before, letters.slice(used))
    if (isComposing) composed.current = letters.length < used ? { before: now, used: letters.length, now, letters } : { before, used, now, letters }
    onInput('keyboard')
    forgetPress()
    edit(now, word !== null && letters.length < word.letters.length)
  }

  // Near its place the piece is in it, and one sees it only there
  const landing = carry?.place && picture ? boxOfSome(picture, shown, mine) : null
  const hand = carry && toFormula(carry.at)
  const isIn = carry?.lift === 0 && landing !== null && hand !== null && Math.hypot(landing.left + Math.min((landing.right - landing.left) / 2, AIM) - hand[0], (landing.top + landing.bottom) / 2 - hand[1]) < SNAPPED

  const cursor = picture && !carry ? cursorBox(picture, editing.row, editing.cursor.path, editing.cursor.at) : null
  const selection = selectionOf(editing)
  const selected = picture && !carry && selection ? boxOf(picture, selection) : null
  const hovered = !carry && !ring && hover && picture ? boxOf(picture, hover.span) : null
  const spoken = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (formula && !('problem' in formula)) spoken.current?.replaceChildren(mathElement(formula.meaning))
  }, [formula])

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div
        ref={desk}
        data-testid="desk"
        className={`relative flex-1 min-h-[26rem] overflow-hidden rounded-3xl bg-panel shadow-(--float) touch-none select-none ${carry ? 'cursor-grabbing' : hover ? 'cursor-grab' : 'cursor-text'}`}
        style={{ WebkitTouchCallout: 'none' }}
        onContextMenu={event => event.preventDefault()}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={cancel}
        onPointerLeave={() => setHover(null)}
      >
        {hovered && <div className="absolute rounded-lg bg-(--ring)" style={styleOf(hovered, 5)} />}
        {selected && <div className="absolute rounded-lg bg-primary/30" style={styleOf(selected, 4)} />}
        {picture && (
          <svg className="absolute overflow-visible pointer-events-none" style={{ left, top: base }} width={1} height={1} viewBox={`0 0 ${UNITS / size} ${UNITS / size}`} aria-hidden="true">
            {picture.marks.map((mark, index) => <path key={index} data-sign={mark.isEmpty ? 'empty' : 'sign'} d={pathOf(mark.glyphs)} className={mark.isEmpty ? 'fill-edge' : isMarkOf(mark, shown, mine) ? `fill-primary ${isIn ? '' : 'opacity-50'}` : 'fill-text-primary'} />)}
          </svg>
        )}
        {formula && 'problem' in formula && <p role="alert" className="absolute inset-x-6 top-1/3 text-error">{formula.problem}</p>}
        {!formula && <p role="status" className="absolute inset-x-6 top-1/3 text-text-secondary">Loading the font of the formulas…</p>}
        {cursor && !selected && <div data-testid="cursor" className={`absolute w-0.5 bg-link ${isFocused ? 'trial-cursor' : 'opacity-40'}`} style={{ ...styleOf(cursor), width: 2, marginLeft: -1 }} />}

        {loose.filter(({ id }) => id !== carry?.id).map(piece => (
          <div key={piece.id} data-loose={piece.id} className="absolute flex items-center -translate-x-1/2 -translate-y-1/2" style={{ left: piece.x, top: piece.y }}>
            <button
              onClick={event => { if (event.detail === 0) { change({ does: 'lay', desk: putAtCursor({ editing, loose }, piece) }); focusField() } }}
              aria-label={`Loose piece ${latexOf(piece.tree)}. Put it at the cursor`}
              className="px-3 py-2 min-h-11 rounded-xl bg-raised cursor-grab"
            >
              <Latex latex={`\\displaystyle ${latexOf(piece.tree)}`} size={LOOSE} />
            </button>
            <button
              data-own-click
              onClick={() => { change({ does: 'lay', desk: { editing, loose: loose.filter(({ id }) => id !== piece.id) } }); focusField() }}
              aria-label="Remove this piece"
              className="key key-flat min-w-8 pointer-coarse:min-w-11 px-0"
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>
        ))}
        {carry && <Carried piece={carry.piece} at={[carry.at[0], carry.at[1] - carry.lift]} size={carry.size} isIn={isIn} />}
        {carry && !carry.place && <p className="absolute inset-x-4 bottom-4 text-sm text-text-secondary text-center pointer-events-none">Here it stays beside the formula</p>}
        <input
          ref={field}
          defaultValue={KEPT}
          onInput={event => readField((event.nativeEvent as InputEvent).isComposing)}
          onCompositionEnd={() => readField(false)}
          onKeyDown={onKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          inputMode={canType && (way === 'typing' || hasKeys) ? 'text' : 'none'}
          autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false}
          aria-label="Formula"
          aria-describedby="trial-place"
          className="absolute w-8 h-8 p-0 border-0 outline-none bg-transparent text-transparent caret-transparent text-base opacity-0 pointer-events-none"
          style={cursor ? { left: styleOf(cursor).left, top: styleOf(cursor).top } : undefined}
        />
        <div ref={spoken} className="sr-only" />
        <p id="trial-place" role="status" className="sr-only">{placeText(editing)}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-3">
        <button className="key" onClick={() => { change({ does: 'undo' }); focusField() }} disabled={steps.past.length === 0}><Icon name="undo" />Undo</button>
        <button className="key" onClick={() => { change({ does: 'redo' }); focusField() }} disabled={steps.future.length === 0}><Icon name="redo" />Redo</button>
        {way === 'both' && <button className="key hidden pointer-coarse:inline-flex" aria-pressed={hasKeys} onClick={() => { setHasKeys(!hasKeys); field.current!.blur(); setTimeout(focusField) }}>{hasKeys ? 'Hide the keyboard' : 'Keyboard'}</button>}
        {hasRing && <button className="key" onClick={openRingAtCursor}>Open the ring</button>}
        {canType && <button className="key hidden pointer-coarse:inline-flex" onClick={() => { edit(insertShape(editing, { kind: 'power' })); focusField() }} aria-label="Exponent"><Latex latex="x^\square" size={18} /></button>}
        {canType && <button className="key hidden pointer-coarse:inline-flex" onClick={() => { edit(leave(editing)); focusField() }}>Next place</button>}
        {hasRing && <p className="text-sm text-text-secondary">Dragging only moves what is written. It does not calculate: a term keeps its sign, also on the other side of =.</p>}
      </div>

      {ring && <Ring
        ring={ring}
        onChoose={index => choose(ring, index)}
        onHot={hot => { if (hot !== ring.hot) setRing({ ...ring, hot }) }}
        onMiddle={widen}
        onBack={() => { if (ring.group) setRing({ ...ring, group: null, hot: null }); else cancel() }}
        onClose={cancel}
      />}
    </div>
  )
}

/** The piece itself in the hand, as large as in the formula. In the formula one sees where it would go. */
function Carried({ piece, at: [x, y], size, isIn }: { piece: Tree; at: Point; size: number; isIn: boolean }) {
  const { latex, read } = useMemo(() => markedLatex(rowOf(piece)), [piece])
  const formula = useFormula(latex)
  if (!formula || 'problem' in formula) return null
  const middle = middleOf(read(formula), rowOf(piece), [], 0)
  return (
    <div data-testid="carried" className={`absolute pointer-events-none ${isIn ? 'opacity-0' : ''}`} style={{ left: x - Math.min(formula.width / 2, AIM) * size, top: y - (formula.ascent + middle) * size }}>
      <OutlinePicture formula={formula} size={size} />
    </div>
  )
}
