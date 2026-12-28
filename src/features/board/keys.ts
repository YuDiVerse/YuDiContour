import { useEffect } from 'react'
import { dispatch, redoChange, select, undoChange } from '../../store/actions'
import { useBuilding } from '../../store/building'
import { fitAll, lookBy, maximize, minimize, showFrame, zoomInHand } from '../../store/looking'
import { forget, useMoving } from '../../store/moving'
import { usePreferences } from '../../store/preferences'
import { findFrame, useApp } from '../../store/state'
import { openDialog, toggleLarge, togglePanel, useUi } from '../../store/ui'
import { frameInHand } from './running'
import { closeTool, pressTool, TOOLS } from './tools'

/** Every shortcut of the board. The dialog "Keyboard and mouse" shows `SHORTCUTS`. */

export const SHORTCUTS: readonly { title: string; keys: readonly { keys: readonly string[]; text: string }[] }[] = [
  {
    title: 'Make', keys: [
      { keys: ['1', '…', String(TOOLS.length)], text: 'Take a tool' },
      { keys: ['Ctrl', 'Enter'], text: 'Run the code' },
      { keys: ['R'], text: 'Run the code' },
      { keys: ['Ctrl', 'Z'], text: 'Undo' },
      { keys: ['Ctrl', 'Shift', 'Z'], text: 'Redo' },
      { keys: ['Del'], text: 'Delete the selected object, or else the frame' },
      { keys: ['Esc'], text: 'Close the form, make the panel small, go back to the board, or select nothing' },
    ],
  },
  {
    title: 'Look around', keys: [
      { keys: ['W', 'A', 'S', 'D'], text: 'Move over the board, or turn a selected 3D frame' },
      { keys: ['Shift', 'W', 'A', 'S', 'D'], text: 'Move inside a 3D frame' },
      { keys: ['E'], text: 'Nearer' },
      { keys: ['Q'], text: 'Further away' },
      { keys: ['0'], text: 'Show everything' },
      { keys: ['M'], text: 'Fill the board with the selected frame' },
    ],
  },
  {
    title: 'Frames', keys: [
      { keys: ['N'], text: 'Select the next frame' },
      { keys: ['Shift', 'N'], text: 'Select the frame before' },
      { keys: ['←', '↑', '→', '↓'], text: 'Move the selected frame, when the board has the focus' },
      { keys: ['Shift', '←', '↑', '→', '↓'], text: 'Change its size' },
    ],
  },
  {
    title: 'Code', keys: [
      { keys: ['Ctrl', 'Space'], text: 'Show the names that fit' },
      { keys: ['Ctrl', 'I'], text: 'Say what the name at the cursor means' },
      { keys: ['Ctrl', 'F'], text: 'Search' },
    ],
  },
  {
    title: 'Windows', keys: [
      { keys: ['\\'], text: 'Open or close the panel' },
      { keys: ['?'], text: 'This list' },
      { keys: ['Esc', 'Tab'], text: 'Leave the code editor. Tab alone writes spaces there' },
    ],
  },
]

/** Fields that need the letters themselves. A slider and a checkbox do not. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLInputElement) return !['range', 'checkbox', 'radio', 'button'].includes(target.type)
  return target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable
}

const isOnBoard = (target: EventTarget | null) => target === document.body || (target instanceof HTMLElement && target.matches('.board-canvas, main'))

/** The Latin letter of a key, also when the keyboard is set to another alphabet. */
const letterOf = ({ key, code }: KeyboardEvent) => (/^[a-z]$/i.test(key) || !code.startsWith('Key') ? key : code.slice(3)).toLowerCase()

const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
const MOVES: Record<string, readonly [right: number, up: number, zoom: number]> = { w: [0, 1, 0], s: [0, -1, 0], a: [-1, 0, 0], d: [1, 0, 0], e: [0, 0, 1], q: [0, 0, -1] }

/** Pixels in a second. */
const SPEED = 700
/** How much larger everything gets in a second. */
const ZOOM_SPEED = 3

/** Moves as long as a key is down, at the same speed on every screen. */
function createMover() {
  const held = new Set<string>()
  let isPan = false
  let request = 0
  let last = 0
  const step = (time: number) => {
    const seconds = Math.min(0.05, (time - last) / 1000)
    last = time
    const [right, up, zoom] = [0, 1, 2].map(part => [...held].reduce((sum, key) => sum + MOVES[key][part], 0))
    if (right !== 0 || up !== 0) lookBy(right * SPEED * seconds, up * SPEED * seconds, isPan)
    if (zoom !== 0) zoomInHand(ZOOM_SPEED ** (zoom * seconds))
    request = held.size > 0 ? requestAnimationFrame(step) : 0
  }
  return {
    press(key: string, shift: boolean) {
      held.add(key)
      isPan = shift
      if (request !== 0) return
      last = performance.now()
      request = requestAnimationFrame(step)
    },
    release: (key: string) => { held.delete(key) },
    stop() {
      held.clear()
      cancelAnimationFrame(request)
      request = 0
    },
  }
}

function selectNext(by: 1 | -1) {
  const state = useApp.getState()
  const { frames } = state.history.board
  if (frames.length === 0) return
  const now = frames.findIndex(({ id }) => id === state.selectedId)
  const next = frames[now === -1 ? (by === 1 ? 0 : frames.length - 1) : (now + by + frames.length) % frames.length]
  if (state.maximized) minimize()
  select(next.id)
  showFrame(next.id)
}

/** One thing closes for each press, the innermost first. */
function goBack(): boolean {
  if (useBuilding.getState().building || useUi.getState().form) closeTool()
  else if (useMoving.getState().picked) forget()
  else if (useUi.getState().isLarge) toggleLarge()
  else if (useApp.getState().maximized) minimize()
  else if (useApp.getState().selectedId !== null) select(null)
  else return false
  return true
}

function moveByArrow([x, y]: readonly [number, number], isResize: boolean, canEdit: boolean) {
  const state = useApp.getState()
  const frame = findFrame(state, state.selectedId)
  if (!frame || state.maximized || !canEdit || useUi.getState().isViewer) return lookBy(60 * x, 60 * y, true)
  const step = (findFrame(state, frame.parentId) ?? state.history.board.settings).gridStep
  if (!isResize) return void dispatch({ type: 'moveFrame', id: frame.id, by: [x * step, y * step, 0] })
  const { bounds } = frame
  // The corner at the lower right moves, as it would under the pointer
  const [width, height] = [Math.max(step, bounds.width + x * step), Math.max(step, bounds.height - y * step)]
  dispatch({ type: 'changeFrame', id: frame.id, changes: { bounds: { x: bounds.x, y: bounds.y + bounds.height - height, width, height } } })
}

/** Moving, zooming and the arrows go on while a key is down. Everything else happens once for each press. */
const goesOn = (event: KeyboardEvent) => !event.ctrlKey && !event.metaKey && !event.altKey &&
  (event.key in ARROWS || letterOf(event) in MOVES || ['+', '=', '-'].includes(event.key))

interface Board {
  /** What Run does. */
  run: () => void
  /** False on the page of a shared board. There the keys only look around. */
  canEdit: boolean
}

/** True when the key did something. */
function press(event: KeyboardEvent, mover: ReturnType<typeof createMover>, { run, canEdit }: Board): boolean {
  const { key, target, shiftKey } = event
  if (event.ctrlKey || event.metaKey) {
    if (event.altKey) return false
    if (key === 'Enter') { run(); return true }
    const letter = letterOf(event)
    // A field of a form has its own undo
    if (isTyping(target) || !canEdit) return false
    if (letter === 'z') (shiftKey ? redoChange : undoChange)()
    else if (letter === 'y' && !shiftKey) redoChange()
    else return false
    return true
  }
  if (event.altKey) return false
  // The editor needs Escape for itself: with Tab after it, the focus leaves
  if (key === 'Escape') return !(target instanceof HTMLElement && target.isContentEditable) && goBack()
  if (isTyping(target)) return false
  const { selectedId } = useApp.getState()
  if (canEdit && (key === 'Delete' || (key === 'Backspace' && isOnBoard(target))) && selectedId !== null) {
    if (!useMoving.getState().picked) return dispatch({ type: 'deleteFrames', ids: [selectedId] })
    void import('../../store/dragging').then(({ deletePicked }) => deletePicked())
    return true
  }
  if (key in ARROWS && isOnBoard(target)) { moveByArrow(ARROWS[key], shiftKey, canEdit); return true }

  if (!usePreferences.getState().usesSingleKeys) return false
  const tool = shiftKey || !canEdit ? undefined : TOOLS[Number(key) - 1]
  if (tool) { pressTool(tool.name); return true }
  const letter = letterOf(event)
  if (letter in MOVES) { mover.press(letter, shiftKey); return true }
  if (!canEdit && (letter === '\\' || letter === '?')) return false
  switch (letter) {
    case 'n': selectNext(shiftKey ? -1 : 1); break
    case 'r': run(); break
    case 'm': {
      const frame = frameInHand(useApp.getState())
      if (useApp.getState().maximized) minimize()
      else if (frame) maximize(frame.id)
      break
    }
    case '0': fitAll(); break
    case '+': case '=': zoomInHand(1.25); break
    case '-': zoomInHand(1 / 1.25); break
    case '\\': togglePanel(); break
    case '?': openDialog('shortcuts'); break
    default: return false
  }
  return true
}

export function useKeys({ run, canEdit }: Board): void {
  useEffect(() => {
    const mover = createMover()
    /** Whether the key that is down did something, because then the browser must not react to its repetitions either. */
    let wasUsed = false
    const onDown = (event: KeyboardEvent) => {
      // A window above the board has the keys for itself, and so has a part that used this one already
      if (event.defaultPrevented || document.querySelector('dialog[open]')) {
        wasUsed = false
        return
      }
      if (!event.repeat || goesOn(event)) wasUsed = press(event, mover, { run, canEdit })
      if (wasUsed) event.preventDefault()
    }
    const onUp = (event: KeyboardEvent) => mover.release(letterOf(event))
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    // The key can come up while another window has the focus
    window.addEventListener('blur', mover.stop)
    return () => {
      mover.stop()
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', mover.stop)
    }
  }, [run, canEdit])
}
