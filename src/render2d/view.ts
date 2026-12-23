import type { Layout } from '../core/board/layout'
import type { Size } from '../core/math/camera'
import type { Vec2 } from '../core/math/vec'
import { layoutIn, type Shown } from '../store/layout'
import { useApp, type AppState } from '../store/state'
import { onThemeChange } from '../store/theme'
import { readColours, type Colours } from './colours'
import { createFormulaLayer } from './formulas'
import { listenToPointers, type Preview } from './input'
import { paint } from './paint'

/**
 * Draws the board and keeps it right, without React. A picture is drawn when something in it changed,
 * at most once for each picture of the screen, and never while the board is still.
 */

export interface ViewElements {
  canvas: HTMLCanvasElement
  /** The formulas, above the canvas. */
  formulas: HTMLElement
  /** The coordinates beside the pointer. */
  readout: HTMLElement
}

export interface ViewCallbacks {
  isDrawing(): boolean
  endDrawing(): void
  /** After each picture. The 3D views lie above the canvas and follow it. */
  onLayout(layout: Layout): void
}

const sameParts = (a: AppState, b: AppState) =>
  a.history.board.frames === b.history.board.frames && a.history.board.view === b.history.board.view &&
  a.history.board.settings === b.history.board.settings && a.scenes === b.scenes && a.selectedId === b.selectedId && a.maximized === b.maximized

export function startView({ canvas, formulas, readout }: ViewElements, shown: Shown, callbacks: ViewCallbacks): () => void {
  const ctx = canvas.getContext('2d', { alpha: false })!
  let size: Size = { width: 0, height: 0 }
  let pixelRatio = 1
  let colours: Colours = readColours(canvas)
  let preview: Preview | null = null
  let request = 0

  function layout(): Layout {
    const state = useApp.getState()
    if (preview?.kind !== 'frame') return layoutIn(state, shown, size)
    const { id, changes } = preview
    const { board } = state.history
    const frames = board.frames.map(frame => (frame.id === id ? { ...frame, ...changes } : frame))
    return layoutIn({ ...state, history: { ...state.history, board: { ...board, frames } } }, shown, size)
  }

  const redraw = () => { request ||= requestAnimationFrame(draw) }

  const layer = createFormulaLayer(formulas, redraw)

  function draw() {
    request = 0
    if (!(size.width > 0 && size.height > 0)) return
    const { scenes, selectedId, history: { board: { settings } } } = useApp.getState()
    const now = layout()
    paint(ctx, {
      layout: now, scenes, selectedId, colours, pixelRatio, gridStep: settings.gridStep,
      outline: preview?.kind === 'outline' ? preview.border : null,
    })
    layer.update(now, scenes)
    callbacks.onLayout(now)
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
    size = { width, height }
    pixelRatio = ratio
    draw()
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
  }

  const stops = [
    () => observer.disconnect(),
    useApp.subscribe((state, before) => {
      // Behind the window of a maximized frame nobody sees whether the board moves
      const isHidden = shown === 'board' && state.maximized !== null && before.maximized !== null
      if (!isHidden && !sameParts(state, before)) redraw()
    }),
    onThemeChange(() => {
      colours = readColours(canvas)
      redraw()
    }),
    listenToPointers(canvas, {
      layout,
      gridStep: () => useApp.getState().history.board.settings.gridStep,
      isInFront: () => shown === 'maximized' || useApp.getState().maximized === null,
      isDrawing: callbacks.isDrawing,
      endDrawing: callbacks.endDrawing,
      preview(next) {
        preview = next
        redraw()
      },
      readout(text, [x, y]: Vec2) {
        readout.hidden = text === null
        if (text === null) return
        readout.textContent = text
        // On the other side of the pointer when there is no room
        const [isRight, isLow] = [x > size.width - 160, y > size.height - 48]
        readout.style.transform = `translate(${x + (isRight ? -14 : 14)}px, ${y + (isLow ? -14 : 18)}px) translate(${isRight ? '-100%' : '0'}, ${isLow ? '-100%' : '0'})`
      },
    }),
    () => layer.remove(),
    () => cancelAnimationFrame(request),
  ]
  return () => stops.forEach(stop => stop())
}
