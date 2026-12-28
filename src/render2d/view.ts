import type { Layout, PlacedFrame } from '../core/board/layout'
import type { Frame } from '../core/board/schema'
import { boxOf, viewWithBox } from '../core/board/place'
import type { View } from '../core/board/schema'
import type { Size } from '../core/math/camera'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import { createSpaceLayer } from '../render3d/layer'
import { screenSpace } from '../render3d/screen'
import { useDraft } from '../store/draft'
import { freeBox, freeSize, fromFree, setAreaSize, toFree } from '../store/area'
import { startBuilding, useBuilding } from '../store/building'
import { shownScenes, useMoving } from '../store/moving'
import { forgetWords } from '../text/blocks'
import { onBentGrids } from './bentLoader'
import { areFormulasLoading, onFormulas } from '../text/formulas'
import { layoutIn, type Shown } from '../store/layout'
import { fitBoard, keepWhole, maximize, outermost, setBoardView } from '../store/looking'
import { currentBoard, findFrame, useApp, type AppState } from '../store/state'
import { useUi } from '../store/ui'
import { usePlaying } from '../store/clock'
import { scenesAt } from '../store/playing'
import { atMoment, coordinatesAt } from '../store/shown'
import { angleUnit, upAxis, usePreferences } from '../store/preferences'
import { readColours, type Colours } from './colours'
import { listenToPointers, type Preview } from './input'
import { buildWhenNeeded } from './large'
import { forgetTextWidths, measureIn, paint, visiblePart, type DrawnText } from './paint'
import { createSpokenTexts } from './spoken'
import { Stamps } from './stamps'
import { NOTHING, TextPlacer, type PlacedText } from './texts'

/**
 * Draws the board and keeps it right, without React. A picture is drawn when something in it changed,
 * at most once for each picture of the screen, and never while the board is still.
 */

/** The board is still when nothing changed for this long. Then texts look for better places. */
const REST_MS = 200
/** The first pictures come before the code that takes hold of objects. */
const HAND_MS = 1000
/** A board that is narrower or lower than this many pixels, as on a phone. */
const SMALL_BOARD = 480

export interface ViewElements {
  canvas: HTMLCanvasElement
  /** The texts of the picture, for screen readers. */
  texts: HTMLElement
  /** The coordinates beside the pointer. */
  readout: HTMLElement
  /** The buttons at the selected frame. */
  tools: HTMLElement
}

const sameParts = (a: AppState, b: AppState) =>
  a.history.board.frames === b.history.board.frames && a.history.board.view === b.history.board.view &&
  a.history.board.settings === b.history.board.settings && a.scenes === b.scenes && a.films === b.films && a.drawnIn === b.drawnIn && a.selectedId === b.selectedId && a.maximized === b.maximized

/** The canvas says what it shows, for tests, and only when nothing moves. */
export type BoardCanvasElement = HTMLCanvasElement & { drawnTexts?: readonly DrawnText[] }

export function startView({ canvas, texts, readout, tools }: ViewElements): () => void {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let size: Size = { width: 0, height: 0 }
  let pixelRatio = 1
  /** Where the canvas lies in the window. */
  let within = { left: 0, top: 0, width: 1, height: 1 }
  let colours: Colours = readColours(canvas)
  let preview: Preview | null = null
  let request = 0

  function layout(): Layout {
    const state = atMoment(useApp.getState())
    const shown: Shown = state.maximized ? 'maximized' : 'board'
    if (preview?.kind !== 'frame') return layoutIn(state, shown, size)
    const { id, changes } = preview
    const { board } = state.history
    const frames = board.frames.map(frame => (frame.id === id ? { ...frame, ...changes } : frame))
    return layoutIn({ ...state, history: { ...state.history, board: { ...board, frames } } }, shown, size)
  }

  const spaceIn = (placed: PlacedFrame) => screenSpace(placed, atMoment(useApp.getState()).history.board.frames, upAxis(), pixelRatio)

  /** What takes hold of objects. Nobody needs it for the first picture, so its code comes after that, or with the pointer. */
  let hand: typeof import('./objectInput') | null = null
  let isHandComing = false
  function loadHand() {
    if (isHandComing) return
    isHandComing = true
    // Without a connection the next move of the pointer tries again
    import('./objectInput').then(loaded => { hand = loaded; redraw() }, () => { isHandComing = false })
  }
  const handTimer = setTimeout(loadHand, HAND_MS)

  const redraw = () => { request ||= requestAnimationFrame(() => draw()) }
  /** Draws once more when nothing moved for a moment. */
  let rest: ReturnType<typeof setTimeout> | undefined
  const settle = () => {
    clearTimeout(rest)
    rest = setTimeout(() => draw(true), REST_MS)
  }

  /** The buttons over the board. Measuring them takes time, so it is done for the first picture of a size and when nothing moves. */
  let covers: Box<Vec2>[] | null = null
  const measureCovers = () => [...canvas.parentElement!.querySelectorAll('[data-covers]')].map((element): Box<Vec2> => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    return { min: [left - within.left, top - within.top], max: [right - within.left, bottom - within.top] }
  }).filter(({ min, max }) => max[0] > min[0])

  const placer = new TextPlacer()
  const stamps = new Stamps()
  const spoken = createSpokenTexts(texts)
  const space = createSpaceLayer(redraw)
  const slowly = buildWhenNeeded(redraw)

  /** Where the texts of the last picture are, by the id of the frame. */
  let lastTexts = new Map<string, readonly PlacedText[]>()

  /** The scenes at the moment that is shown, with what the pointer moves. The same as long as nothing of it changes, because what is made for 3D is kept by them. */
  let shown: { parts: readonly unknown[]; scenes: AppState['scenes'] } | null = null
  /** A formula that turns into a circle needs its outline, which can come later. */
  let formulasMade = 0
  function scenesNow() {
    const state = useApp.getState()
    const { time } = usePlaying.getState()
    const { held } = useMoving.getState()
    const { building } = useBuilding.getState()
    const { frames } = atMoment(state).history.board
    const parts = [state.scenes, state.films, time, colours, held, building, hand, ...(time === null ? [null, 0] : [frames, formulasMade])]
    if (!shown || shown.parts.some((part, index) => part !== parts[index])) shown = { parts, scenes: shownScenes(scenesAt(state, time, colours.text, frames), { held }, building && hand ? hand.paleOf(building) : null) }
    return shown.scenes
  }

  /** Above the selected frame, or in it when there is no room. */
  function placeTools({ board, frames }: Layout, selectedId: string | null) {
    const placed = board && frames.find(({ frame }) => frame.id === selectedId)
    const isHidden = !placed?.clip || preview !== null
    tools.style.visibility = isHidden ? 'hidden' : 'visible'
    if (isHidden || !placed?.clip) return
    const { offsetWidth: width, offsetHeight: height } = tools
    const { min, max } = placed.clip
    const x = Math.min(size.width - width - 6, Math.max(6, max[0] - width))
    const y = min[1] - height - 8 >= 6 ? min[1] - height - 8 : Math.min(size.height - height - 6, Math.max(6, min[1] + 8))
    tools.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }

  function draw(isStill = false) {
    cancelAnimationFrame(request)
    request = 0
    if (!(size.width > 0 && size.height > 0)) return
    const { selectedId, history: { board: { settings, frames } } } = useApp.getState()
    const scenes = scenesNow()
    const now = layout()
    const { draft } = useDraft.getState()
    const look = usePreferences.getState()
    const coordinatesOf = (frame: Frame) => coordinatesAt(useApp.getState(), frame, usePlaying.getState().time)
    const spaces = now.frames.filter(({ frame, clip }) => frame.mode === '3d' && clip).map(spaceIn)
    const isViewer = useUi.getState().isViewer
    if (isStill) covers = null
    covers ??= measureCovers()
    const places = placer.place({
      layout: now, spaces, scenes, colours, widthOf: measureIn(ctx), free: freeBox(), covers, isStill, growsLabels: look.growsLabels,
    })
    lastTexts = new Map([...places].map(([{ frame }, { texts }]) => [frame.id, texts]))
    const pictures = space.draw(spaces.map(one => ({
      root: one.placed.frame, frames: one.frames, part: visiblePart(one, pixelRatio),
      size: { width: Math.round(one.size.width * pixelRatio), height: Math.round(one.size.height * pixelRatio) },
      texts: (places.get(one.placed) ?? NOTHING).texts.filter(({ inSpace }) => inSpace), ground: now.board ? colours.panel : colours.background,
      draft: draft && one.frames.some(({ frame }) => frame.id === draft.parentId) ? draft : null,
    })), { frames, scenes, coordinatesOf, angles: angleUnit(look), selectedId, colours, up: upAxis(), pixelRatio, isStill })
    const drawn = paint(ctx, {
      layout: now, scenes, coordinatesOf, spaces, pictures, texts: places, selectedId, colours, pixelRatio, gridStep: settings.gridStep, look,
      outline: preview?.kind === 'outline' ? preview.border : null, within, isFixed: isViewer, slowly, stamps, isStill, handles: hand?.handlesNow(now, spaces),
    })
    const isLast = isStill && !placer.isWaiting
    ;(canvas as BoardCanvasElement).drawnTexts = isLast ? drawn : undefined
    if (placer.isWaiting && !areFormulasLoading()) redraw()
    else if (!isStill) settle()
    else spoken.update(now, spaces, scenes)
    placeTools(now, selectedId)
    // The page of a shared board shows a picture until then
    if (spaces.length === 0 || pictures.canvas || pictures.message === null || !pictures.message.startsWith('Loading')) canvas.dataset.drawn = ''
  }

  /** What a new board waits for. An example looks right on every screen from its first picture. */
  function startWhenNew() {
    const { fitsNext, opensTool, hasPanel } = useUi.getState()
    if ((!fitsNext && !opensTool) || !(size.width > 0 && size.height > 0)) return
    useUi.setState({ fitsNext: false, opensTool: null })
    if (fitsNext) {
      fitBoard(false)
      // The board around a single frame only takes its room
      const { frames } = currentBoard()
      if (frames.length === 1 && (!hasPanel || Math.min(size.width, size.height) < SMALL_BOARD) && !useApp.getState().maximized) maximize(frames[0].id)
    }
    if (opensTool) startBuilding(opensTool)
  }

  /** The view before a panel took a part of the board area, and the one that this made. */
  let moved: { size: Size; view: View; next: View } | null = null

  /**
   * What was at the top left stays there when a panel opens, so nothing jumps. Only the frame in hand moves into what is
   * left. When the panel closes again and nobody moved the board in between, everything is where it was.
   */
  function keepPlace(before: Size) {
    const { view, frames } = useApp.getState().history.board
    if (moved && moved.next === view && moved.size.width === size.width && moved.size.height === size.height) {
      setBoardView(moved.view)
      moved = null
      return
    }
    setBoardView({ ...view, x: view.x + (size.width - before.width) / 2 / view.zoom, y: view.y - (size.height - before.height) / 2 / view.zoom })
    if (size.width >= before.width && size.height >= before.height) return
    const frame = outermost(useApp.getState(), useApp.getState().selectedId ?? (frames.length === 1 ? frames[0].id : ''))
    if (frame) setBoardView(fromFree(viewWithBox(toFree(currentBoard().view), boxOf(frame), freeSize())))
    const isSecond = moved?.next === view
    moved = { size: isSecond ? moved!.size : before, view: isSecond ? moved!.view : view, next: currentBoard().view }
  }

  /** The maximized view before a panel took a part of its area, and the one that this made. */
  let shrunk: { id: string; size: Size; view: View; next: View } | null = null

  /** A panel makes a frame that fills the board smaller, and does not cut it off. When it closes, everything is as it was. */
  function shrink(before: Size) {
    const { maximized } = useApp.getState()
    if (!maximized || findFrame(useApp.getState(), maximized.id)?.mode !== '2d') return
    const start = shrunk?.id === maximized.id && shrunk.next === maximized.view ? shrunk : { size: before, view: maximized.view }
    keepWhole(maximized.id, start.view, start.size, size)
    shrunk = { id: maximized.id, size: start.size, view: start.view, next: useApp.getState().maximized!.view }
  }

  /** `whole` is the size in pixels of the screen, when the browser tells it. Otherwise text can be blurred by half a pixel. */
  function resize(width: number, height: number, whole?: ResizeObserverSize) {
    const ratio = window.devicePixelRatio || 1
    // A browser that only plays another pixel ratio, as in tests, tells the size without it
    const count = (told: number | undefined, length: number) => (told !== undefined && Math.abs(told - length * ratio) < 1 ? told : Math.round(length * ratio))
    const [columns, rows] = [count(whole?.inlineSize, width), count(whole?.blockSize, height)]
    if (canvas.width !== columns || canvas.height !== rows) {
      canvas.width = columns
      canvas.height = rows
      // An empty canvas would flash until the next picture
      cancelAnimationFrame(request)
      request = 0
    } else if (size.width === width && size.height === height && pixelRatio === ratio) return
    const before = size
    size = { width, height }
    pixelRatio = ratio
    covers = null
    const { left, top } = canvas.getBoundingClientRect()
    within = { left, top, width: window.innerWidth, height: window.innerHeight }
    setAreaSize(size)
    if (before.width > 0) keepPlace(before)
    if (before.width > 0 && before.height > 0 && width > 0 && height > 0) shrink(before)
    startWhenNew()
    draw()
  }

  let isOver = false
  /** For a browser that does not tell when the window moves to a screen with other pixels. */
  function watchRatio() {
    matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => {
      if (isOver) return
      resize(canvas.clientWidth, canvas.clientHeight)
      watchRatio()
    }, { once: true })
  }

  const observer = new ResizeObserver(entries => {
    const { contentRect: { width, height }, devicePixelContentBoxSize } = entries[entries.length - 1]
    resize(width, height, devicePixelContentBoxSize?.[0])
  })
  try {
    // It also tells when the window moves to a screen with other pixels
    observer.observe(canvas, { box: 'device-pixel-content-box' })
  } catch {
    observer.observe(canvas)
    watchRatio()
  }

  // After the graphics card started again, the canvas is empty and nothing else would ask for a picture
  canvas.addEventListener('contextrestored', redraw)
  // The numbers were measured with another font
  const onFonts = () => {
    forgetTextWidths()
    forgetWords()
    stamps.clear()
    redraw()
  }
  document.fonts?.addEventListener('loadingdone', onFonts)

  const stops = [
    () => { isOver = true },
    () => clearTimeout(rest),
    () => clearTimeout(handTimer),
    onBentGrids(redraw),
    onFormulas(() => {
      formulasMade++
      redraw()
    }),
    () => observer.disconnect(),
    () => canvas.removeEventListener('contextrestored', redraw),
    () => document.fonts?.removeEventListener('loadingdone', onFonts),
    useApp.subscribe((state, before) => {
      if (!sameParts(state, before)) redraw()
    }),
    usePreferences.subscribe(() => {
      const next = readColours(canvas)
      // Everything in 3D is made again for other colours
      if (JSON.stringify(next) !== JSON.stringify(colours)) colours = next
      redraw()
    }),
    useDraft.subscribe(redraw),
    usePlaying.subscribe(({ time }, before) => { if (time !== before.time) redraw() }),
    useMoving.subscribe(redraw),
    useBuilding.subscribe(redraw),
    useUi.subscribe(startWhenNew),
    listenToPointers(canvas, {
      layout,
      space: spaceIn,
      hand() {
        loadHand()
        return hand
      },
      boxOf: (id, object) => lastTexts.get(id)?.find(text => text.object === object)?.box,
      gridStep: () => useApp.getState().history.board.settings.gridStep,
      preview(next) {
        preview = next
        redraw()
      },
      readout(text, [x, y]: Vec2, away = [-1, -1]) {
        readout.hidden = text === null
        if (text === null) return
        readout.textContent = text
        // On the other side of the pointer when there is no room
        const isRight = x > size.width - 160 || (away[0] > 0 && x > 160)
        const isLow = y > size.height - 48 || (away[1] > 0 && y > 48)
        readout.style.transform = `translate(${x + (isRight ? -14 : 14)}px, ${y + (isLow ? -14 : 18)}px) translate(${isRight ? '-100%' : '0'}, ${isLow ? '-100%' : '0'})`
      },
    }),
    () => space.remove(),
    () => cancelAnimationFrame(request),
  ]
  return () => stops.forEach(stop => stop())
}
