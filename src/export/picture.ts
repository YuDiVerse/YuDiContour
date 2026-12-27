import { boxOf, mostZoomFor, viewOfBoxes } from '../core/board/place'
import { layoutOf, layoutOfFrame, placedFrame, type Layout } from '../core/board/layout'
import type { Board, Frame, View } from '../core/board/schema'
import { nameOfFrame } from '../core/code/describe'
import { boxAround } from '../core/math/clip'
import type { Size } from '../core/math/camera'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import { coloursOf, readColours, type Colours } from '../render2d/colours'
import { createFormulaLayer } from '../render2d/formulas'
import { paint, visiblePart } from '../render2d/paint'
import { SlowPictures } from '../render2d/slowly'
import { createSpaceLayer } from '../render3d/layer'
import { screenSpace } from '../render3d/screen'
import { upAxis, usePreferences, type Preferences } from '../store/preferences'
import { scenesFor } from '../store/runner'
import { seenInPicture } from '../store/seen'
import { useApp, type AppState } from '../store/state'
import { drawFormulas, fontStyles, type Surface } from './ink'
import { SvgContext } from './svg'

/** A picture of the board or of one frame, as a file. It is drawn again, so it is sharper than the screen. */

export interface PictureOrder {
  /** The id of a frame, or null for the whole board. */
  frameId: string | null
  format: 'png' | 'svg'
  /** Pixels of the picture for one pixel of the page. */
  scale: 1 | 2 | 4
}

/** The longer side, in pixels of the page. A label has its usual size there. */
const LONG_SIDE = 1000
/** Free space around the frames, and above them for their names. */
const MARGIN = 28
/** The graphics card gives the 3D pictures of an SVG this many pixels for each one of the page. */
const SVG_RATIO = 2
/** Formulas and the 3D view have to load the first time, and Python can be busy with a run. */
const PATIENCE_MS = 15_000

const LAYOUT_ZOOM = 50

/** What of the board is in the picture, in units of the board. */
function areaOf(frameId: string | null): Box<Vec2> | null {
  const { frames } = useApp.getState().history.board
  if (frameId === null) return frames.length === 0 ? null : boxAround(frames.filter(({ parentId }) => parentId === null).map(boxOf).flatMap(({ min, max }) => [min, max]))
  // Where a frame inside other frames lies depends on their views
  const placed = placedFrame(layoutOf(frames, { x: 0, y: 0, zoom: LAYOUT_ZOOM }, { width: 1e7, height: 1e7 }), frameId)
  if (!placed) return null
  const unit = (value: number) => (value - 5e6) / LAYOUT_ZOOM
  const { min, max } = placed.box
  return { min: [unit(min[0]), -unit(max[1])], max: [unit(max[0]), -unit(min[1])] }
}

function layoutFor(frameId: string | null): Layout | null {
  const area = areaOf(frameId)
  if (!area) return null
  const [width, height] = [area.max[0] - area.min[0], area.max[1] - area.min[1]]
  const zoom = (LONG_SIDE - 2 * MARGIN) / Math.max(width, height)
  const view: View = { x: (area.min[0] + area.max[0]) / 2, y: (area.min[1] + area.max[1]) / 2, zoom }
  return layoutOf(useApp.getState().history.board.frames, view, { width: Math.round(width * zoom + 2 * MARGIN), height: Math.round(height * zoom + 2 * MARGIN) })
}

const nextPicture = () => new Promise(resolve => setTimeout(resolve, 30))

export async function makePicture({ frameId, format, scale }: PictureOrder): Promise<Blob> {
  const layout = layoutFor(frameId)
  if (!layout) throw new Error('There is nothing to save. Add a frame first.')
  const { frames, settings } = useApp.getState().history.board
  return draw(layout, await scenesOf(layout), {
    format, pixelRatio: format === 'svg' ? SVG_RATIO : scale, colours: readColours(document.documentElement), look: usePreferences.getState(),
    title: frameId === null ? settings.name : nameOfFrame(frames.find(({ id }) => id === frameId)!),
  })
}

const CARD: Size = { width: 840, height: 525 }
const CARD_RATIO = 960 / CARD.width

/** The open board for the list of boards, in both themes: a single frame fills the picture, and several are there with some space around them. Null for an empty board. */
export async function makeCards(format: 'webp' | 'jpeg' = 'webp'): Promise<{ light: Blob; dark: Blob } | null> {
  const layout = cardLayout(CARD)
  if (!layout) return null
  const scenes = await scenesOf(layout)
  const kind = { format, pixelRatio: CARD_RATIO }
  return { light: await drawCard(layout, scenes, 'light', kind), dark: await drawCard(layout, scenes, 'dark', kind) }
}

/** The same for messengers and search engines: one theme, and a kind of picture that all of them know. */
export async function makePreview({ width, height }: Size): Promise<Blob | null> {
  const ratio = 1.5
  const layout = cardLayout({ width: width / ratio, height: height / ratio })
  return layout && drawCard(layout, await scenesOf(layout), 'dark', { format: 'jpeg', pixelRatio: ratio })
}

function drawCard(layout: Layout, scenes: Scenes, theme: 'light' | 'dark', kind: Pick<Drawing, 'format' | 'pixelRatio'>): Promise<Blob> {
  const colours = coloursOf(theme)
  return draw(layout, scenes, {
    ...kind, title: useApp.getState().history.board.settings.name, isBare: true,
    // It lies on a card
    colours: { ...colours, background: colours.panel }, look: { ...usePreferences.getState(), showsNumbers: false },
  })
}

function cardLayout(size: Size): Layout | null {
  const { trialId, history: { board } } = useApp.getState()
  const frames = board.frames.filter(({ id }) => id !== trialId)
  const outer = frames.filter(({ parentId }) => parentId === null)
  if (outer.length === 0) return null
  if (outer.length > 1) return layoutOf(frames, viewOfBoxes(outer.map(boxOf), size, mostZoomFor(outer.map(boxOf), LAYOUT_ZOOM))!, size)
  return layoutOfFrame(frames, outer[0], size)
}

/** What a visitor sees before any code runs. Each frame can fill a window there, and one can pan a little further than that. */
const VISITOR: Size = { width: 1200, height: 800 }

export async function scenesForVisitors(frames: readonly Frame[]): Promise<Scenes> {
  const size = { width: 2 * VISITOR.width, height: 2 * VISITOR.height }
  const views = frames.filter(({ parentId }) => parentId === null).flatMap(frame => [...seenInPicture(layoutOfFrame(frames, frame, VISITOR, size), frames)])
  return patiently(scenesFor(new Map(views)))
}

/** A frame of the open board, or of a copy with changes, such as a proposal of the assistant. `drawn`: what the changed frames show, for this size. */
export async function makeFramePicture(board: Board, frame: Frame, size: Size, drawn: Scenes): Promise<Blob> {
  const layout = layoutOfFrame(board.frames, frame, size)
  const others = [...seenInPicture(layout, board.frames)].filter(([id]) => !Object.hasOwn(drawn, id))
  const scenes = { ...await patiently(scenesFor(new Map(others))), ...drawn }
  const colours = readColours(document.documentElement)
  return draw(layout, scenes, { format: 'webp', pixelRatio: 2, colours, look: usePreferences.getState(), title: nameOfFrame(frame) }, board)
}

type Scenes = AppState['scenes']

interface Drawing {
  format: 'png' | 'svg' | 'webp' | 'jpeg'
  pixelRatio: number
  colours: Colours
  look: Preferences
  title: string
  /** Without axes and a floor in 3D. */
  isBare?: boolean
}

/** The curves of the screen are cut off where the screen ends, so a picture has its own. Without Python it has those of the screen. */
const scenesOf = (layout: Layout): Promise<Scenes> => patiently(scenesFor(seenInPicture(layout, useApp.getState().history.board.frames)))

const patiently = async (scenes: Promise<Scenes>): Promise<Scenes> =>
  await Promise.race([scenes, new Promise<null>(resolve => setTimeout(() => resolve(null), PATIENCE_MS))]) ?? useApp.getState().scenes

async function draw(layout: Layout, scenes: Scenes, { format, pixelRatio, colours, look, title, isBare = false }: Drawing, { frames, settings } = useApp.getState().history.board): Promise<Blob> {
  const { size } = layout
  const [width, height] = [Math.round(size.width * pixelRatio), Math.round(size.height * pixelRatio)]

  const container = document.createElement('div')
  container.setAttribute('aria-hidden', 'true')
  container.style.cssText = `position:fixed;left:0;top:0;width:${size.width}px;height:${size.height}px;visibility:hidden;pointer-events:none;z-index:-1;font-size:15px;color:${colours.text}`
  document.body.append(container)
  let isWaiting = true
  const again = () => { isWaiting = true }
  const formulas = createFormulaLayer(container, again)
  const space = createSpaceLayer(again)
  try {
    const spaces = layout.frames.filter(({ frame, clip }) => frame.mode === '3d' && clip).map(placed => screenSpace(placed, frames, upAxis(), pixelRatio))
    const drawSpaces = () => space.draw(spaces.map(one => ({
      root: one.placed.frame, frames: one.frames, part: visiblePart(one, pixelRatio), draft: null,
      size: { width: Math.round(one.size.width * pixelRatio), height: Math.round(one.size.height * pixelRatio) },
    })), { frames, scenes, selectedId: null, colours, up: upAxis(), pixelRatio, isBare })

    const end = performance.now() + PATIENCE_MS
    let pictures = drawSpaces()
    formulas.update(layout, spaces, scenes)
    while ((isWaiting || (spaces.length > 0 && !pictures.canvas)) && performance.now() < end) {
      isWaiting = false
      await nextPicture()
      pictures = drawSpaces()
      formulas.update(layout, spaces, scenes)
      // Without WebGL the frame says so, also in the picture
      if (pictures.message && !pictures.message.startsWith('Loading') && !isWaiting) break
    }
    await document.fonts.ready

    const canvas = Object.assign(document.createElement('canvas'), { width: format === 'svg' ? 1 : width, height: format === 'svg' ? 1 : height })
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser has no memory for such a large picture. Choose a smaller size.')
    const svg = format === 'svg' ? new SvgContext({ width, height }, ctx) : null
    const surface: Surface = svg ?? ctx
    // Nothing waits between the 3D picture and its copy, because the board uses the same graphics card
    let isBuilding: boolean
    const pieces = new SlowPictures(() => { isBuilding = true })
    const slowly = svg ? undefined : { begin: pieces.begin.bind(pieces), draw: (...all: Parameters<SlowPictures['draw']>) => { pieces.draw(...all); return true } }
    do {
      isBuilding = false
      pictures = drawSpaces()
      paint(surface as CanvasRenderingContext2D, {
        layout, scenes, spaces, pictures, selectedId: null, colours, pixelRatio, gridStep: settings.gridStep, look, outline: null, hasOnlyStrokes: true, slowly,
      })
      // Many points take long, and the user goes on working meanwhile
      if (isBuilding) await new Promise(resolve => setTimeout(resolve))
    } while (isBuilding)
    const fonts = drawFormulas(surface, container, pixelRatio)
    if (svg) {
      return new Blob([svg.finish(title, await fontStyles(fonts), size.width, size.height)], { type: 'image/svg+xml' })
    }
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
      (blob ? resolve(blob) : reject(new Error('This browser has no memory for such a large picture. Choose a smaller size.'))), `image/${format}`, 0.85))
  } finally {
    formulas.remove()
    space.remove()
    container.remove()
  }
}
