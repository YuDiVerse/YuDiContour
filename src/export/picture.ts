import { boxOf, mostZoomFor, viewOfBoxes } from '../core/board/place'
import { layoutOf, layoutOfFrame, placedFrame, type Layout } from '../core/board/layout'
import type { Board, Frame, View } from '../core/board/schema'
import { nameOfFrame } from '../core/code/describe'
import { boxAround } from '../core/math/clip'
import type { Size } from '../core/math/camera'
import type { Box } from '../core/math/curve'
import type { Vec2 } from '../core/math/vec'
import { coloursOf, readColours, type Colours } from '../render2d/colours'
import { measureIn, paint, visiblePart } from '../render2d/paint'
import { SlowPictures } from '../render2d/slowly'
import { NOTHING, TextPlacer } from '../render2d/texts'
import { createSpaceLayer } from '../render3d/layer'
import { screenSpace } from '../render3d/screen'
import { angleUnit, upAxis, usePreferences, type Preferences } from '../store/preferences'
import { chosenMoment, scenesAt } from '../store/playing'
import { scenesFor, type Drawn } from '../store/runner'
import { seenInPicture } from '../store/seen'
import { coordinatesAt, framesAt } from '../store/shown'
import { useApp, type AppState } from '../store/state'
import { loadBentGrids } from '../render2d/bentLoader'
import { onFormulas } from '../text/formulas'
import { fontStyles } from './fonts'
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

/** All frames of the open board, as they are at the moment that the user has chosen. Curves are sampled for those of the board itself. */
const framesNow = () => framesAt(useApp.getState().films, useApp.getState().history.board.frames, chosenMoment())

/** What of the board is in the picture, in units of the board. */
function areaOf(frameId: string | null, frames: readonly Frame[]): Box<Vec2> | null {
  if (frameId === null) return frames.length === 0 ? null : boxAround(frames.filter(({ parentId }) => parentId === null).map(boxOf).flatMap(({ min, max }) => [min, max]))
  // Where a frame inside other frames lies depends on their views
  const placed = placedFrame(layoutOf(frames, { x: 0, y: 0, zoom: LAYOUT_ZOOM }, { width: 1e7, height: 1e7 }), frameId)
  if (!placed) return null
  const unit = (value: number) => (value - 5e6) / LAYOUT_ZOOM
  const { min, max } = placed.box
  return { min: [unit(min[0]), -unit(max[1])], max: [unit(max[0]), -unit(min[1])] }
}

function layoutFor(frameId: string | null, frames: readonly Frame[]): Layout | null {
  const area = areaOf(frameId, frames)
  if (!area) return null
  const [width, height] = [area.max[0] - area.min[0], area.max[1] - area.min[1]]
  const zoom = (LONG_SIDE - 2 * MARGIN) / Math.max(width, height)
  const view: View = { x: (area.min[0] + area.max[0]) / 2, y: (area.min[1] + area.max[1]) / 2, zoom }
  return layoutOf(frames, view, { width: Math.round(width * zoom + 2 * MARGIN), height: Math.round(height * zoom + 2 * MARGIN) })
}

const nextPicture = () => new Promise(resolve => setTimeout(resolve, 30))

export async function makePicture({ frameId, format, scale }: PictureOrder): Promise<Blob> {
  const { board } = useApp.getState().history
  const usual = layoutFor(frameId, board.frames)
  if (!usual) throw new Error('There is nothing to save. Add a frame first.')
  const [frames, moment] = [framesNow(), chosenMoment()]
  const colours = readColours(document.documentElement)
  return draw(layoutFor(frameId, frames)!, scenesAt(await drawnFor(usual), moment, colours.text, frames), {
    format, pixelRatio: format === 'svg' ? SVG_RATIO : scale, colours, look: usePreferences.getState(),
    title: frameId === null ? board.settings.name : nameOfFrame(frames.find(({ id }) => id === frameId)!),
  }, { ...board, frames })
}

const CARD: Size = { width: 840, height: 525 }
const CARD_RATIO = 960 / CARD.width

/** The open board for the list of boards, in both themes: a single frame fills the picture, and several are there with some space around them. Null for an empty board. */
export async function makeCards(format: 'webp' | 'jpeg' = 'webp'): Promise<{ light: Blob; dark: Blob } | null> {
  const card = await cardOf(CARD)
  const kind = { format, pixelRatio: CARD_RATIO }
  return card && { light: await drawCard(card, 'light', kind), dark: await drawCard(card, 'dark', kind) }
}

/** The same for messengers and search engines: one theme, and a kind of picture that all of them know. */
export async function makePreview({ width, height }: Size): Promise<Blob | null> {
  const ratio = 1.5
  const card = await cardOf({ width: width / ratio, height: height / ratio })
  return card && drawCard(card, 'dark', { format: 'jpeg', pixelRatio: ratio })
}

interface Card { layout: Layout; frames: readonly Frame[]; drawn: Drawn; moment: number | null }

/** What is on it at the moment that the user has chosen now. */
async function cardOf(size: Size): Promise<Card | null> {
  const [frames, moment, usual] = [framesNow(), chosenMoment(), cardLayout(size, useApp.getState().history.board.frames)]
  return usual && { layout: cardLayout(size, frames)!, frames, moment, drawn: await drawnFor(usual) }
}

function drawCard({ layout, frames, drawn, moment }: Card, theme: 'light' | 'dark', kind: Pick<Drawing, 'format' | 'pixelRatio'>): Promise<Blob> {
  const colours = coloursOf(theme)
  const { board } = useApp.getState().history
  return draw(layout, scenesAt(drawn, moment, colours.text, frames), {
    ...kind, title: board.settings.name, isBare: true,
    // It lies on a card
    colours: { ...colours, background: colours.panel }, look: { ...usePreferences.getState(), showsNumbers: false },
  }, { ...board, frames })
}

function cardLayout(size: Size, all: readonly Frame[]): Layout | null {
  const { trialId } = useApp.getState()
  const frames = all.filter(({ id }) => id !== trialId)
  const outer = frames.filter(({ parentId }) => parentId === null)
  if (outer.length === 0) return null
  if (outer.length > 1) return layoutOf(frames, viewOfBoxes(outer.map(boxOf), size, mostZoomFor(outer.map(boxOf), LAYOUT_ZOOM))!, size)
  return layoutOfFrame(frames, outer[0], size)
}

/** What a visitor sees before any code runs. Each frame can fill a window there, and one can pan a little further than that. */
const VISITOR: Size = { width: 1200, height: 800 }

export async function scenesForVisitors(frames: readonly Frame[]): Promise<Drawn> {
  const size = { width: 2 * VISITOR.width, height: 2 * VISITOR.height }
  const views = frames.filter(({ parentId }) => parentId === null).flatMap(frame => [...seenInPicture(layoutOfFrame(frames, frame, VISITOR, size), frames)])
  return patiently(scenesFor(new Map(views)))
}

/** A frame of the open board, or of a copy with changes, such as a proposal of the assistant. `drawn`: what the changed frames show, for this size. */
export async function makeFramePicture(board: Board, frame: Frame, size: Size, drawn: Scenes, drawnFilms: AppState['films'] = {}): Promise<Blob> {
  const others = [...seenInPicture(layoutOfFrame(board.frames, frame, size), board.frames)].filter(([id]) => !Object.hasOwn(drawn, id))
  const { films } = useApp.getState()
  // What is proposed has its last picture, and the others the one of the moment that the user chose
  const known = Object.fromEntries(Object.entries(films).filter(([id]) => !Object.hasOwn(drawn, id)))
  const frames = framesAt(drawnFilms, framesAt(known, board.frames, chosenMoment()), null)
  const colours = readColours(document.documentElement)
  const scenes = { ...scenesAt(await patiently(scenesFor(new Map(others))), chosenMoment(), colours.text, frames), ...drawn }
  return draw(layoutOfFrame(frames, frames.find(({ id }) => id === frame.id)!, size), scenes, { format: 'webp', pixelRatio: 2, colours, look: usePreferences.getState(), title: nameOfFrame(frame) }, { ...board, frames }, { ids: Object.keys(drawn), films: drawnFilms })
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
const drawnFor = (layout: Layout): Promise<Drawn> => patiently(scenesFor(seenInPicture(layout, useApp.getState().history.board.frames)))

const patiently = async (drawn: Promise<Drawn>): Promise<Drawn> =>
  await Promise.race([drawn, new Promise<null>(resolve => setTimeout(() => resolve(null), PATIENCE_MS))]) ?? useApp.getState()

async function draw(layout: Layout, scenes: Scenes, { format, pixelRatio, colours, look, title, isBare = false }: Drawing, { frames, settings }: { frames: readonly Frame[]; settings: Board['settings'] }, changed: { ids: readonly string[]; films: AppState['films'] } = { ids: [], films: {} }): Promise<Blob> {
  const [state, moment] = [useApp.getState(), chosenMoment()]
  const coordinatesOf = (frame: Frame) => {
    if (!changed.ids.includes(frame.id)) return coordinatesAt(state, frame, moment)
    return frame.coordinates ? changed.films[frame.id]?.frame?.coordinates(Infinity, frame.coordinates) ?? frame.coordinates : null
  }
  const { size } = layout
  const [width, height] = [Math.round(size.width * pixelRatio), Math.round(size.height * pixelRatio)]

  if (layout.frames.some(({ frame }) => frame.mode === '2d' && coordinatesOf(frame))) await loadBentGrids()
  let isWaiting = true
  const again = () => { isWaiting = true }
  const placer = new TextPlacer()
  const stopWaiting = onFormulas(again)
  const space = createSpaceLayer(again)
  try {
    const spaces = layout.frames.filter(({ frame, clip }) => frame.mode === '3d' && clip).map(placed => screenSpace(placed, frames, upAxis(), pixelRatio))
    const canvas = Object.assign(document.createElement('canvas'), { width: format === 'svg' ? 1 : width, height: format === 'svg' ? 1 : height })
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser has no memory for such a large picture. Choose a smaller size.')
    const findPlaces = () => placer.place({ layout, spaces, scenes, colours, widthOf: measureIn(ctx), isStill: true, growsLabels: look.growsLabels })
    let texts = findPlaces()
    const drawSpaces = () => space.draw(spaces.map(one => ({
      root: one.placed.frame, frames: one.frames, part: visiblePart(one, pixelRatio), draft: null, texts: (texts.get(one.placed) ?? NOTHING).texts.filter(({ inSpace }) => inSpace), ground: layout.board ? colours.panel : colours.background,
      size: { width: Math.round(one.size.width * pixelRatio), height: Math.round(one.size.height * pixelRatio) },
    })), { frames, scenes, coordinatesOf, angles: angleUnit(look), selectedId: null, colours, up: upAxis(), pixelRatio, isBare, isStill: true })

    const end = performance.now() + PATIENCE_MS
    let pictures = drawSpaces()
    while ((isWaiting || placer.isWaiting || (spaces.length > 0 && !pictures.canvas)) && performance.now() < end) {
      isWaiting = false
      await nextPicture()
      texts = findPlaces()
      pictures = drawSpaces()
      // Without WebGL the frame says so, also in the picture
      if (pictures.message && !pictures.message.startsWith('Loading') && !isWaiting && !placer.isWaiting) break
    }
    await document.fonts.ready
    texts = findPlaces()

    const svg = format === 'svg' ? new SvgContext({ width, height }, ctx) : null
    // The writer has the calls that the drawing uses
    const surface = (svg ?? ctx) as CanvasRenderingContext2D
    // Nothing waits between the 3D picture and its copy, because the board uses the same graphics card
    let isBuilding: boolean
    const pieces = new SlowPictures(() => { isBuilding = true })
    const slowly = svg ? undefined : { begin: pieces.begin.bind(pieces), draw: (...all: Parameters<SlowPictures['draw']>) => { pieces.draw(...all); return true } }
    do {
      isBuilding = false
      pictures = drawSpaces()
      paint(surface, {
        layout, scenes, coordinatesOf, spaces, pictures, texts, selectedId: null, colours, pixelRatio, gridStep: settings.gridStep, look, outline: null, hasOnlyStrokes: true, slowly,
      })
      // Many points take long, and the user goes on working meanwhile
      if (isBuilding) await new Promise(resolve => setTimeout(resolve))
    } while (isBuilding)
    if (svg) return new Blob([svg.finish(title, await fontStyles(svg.letters), size.width, size.height)], { type: 'image/svg+xml' })
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob =>
      (blob ? resolve(blob) : reject(new Error('This browser has no memory for such a large picture. Choose a smaller size.'))), `image/${format}`, 0.85))
  } finally {
    stopWaiting()
    space.remove()
  }
}
