import { dismiss, notify } from '../store/actions'
import type { PictureCell, PictureSettings, SpaceRenderer, WantedPicture } from './renderer'

export type SpaceNumbers = Pick<typeof import('./renderer'), 'spaceGridOf' | 'labelsInSpace'>

/**
 * The way from the board to the 3D pictures. Three.js is more than half of the code of the app, so it
 * loads when the first 3D frame appears. Until then, and when the browser cannot draw in 3D, there are
 * no pictures and `message` says why.
 */

export type { PictureCell, WantedPicture }

const LOADING = 'Loading the 3D view...'
const STOPPED = 'The graphics card stopped. The picture comes back when it works again.'

/** One for the whole app. */
let renderer: SpaceRenderer | null = null
let numbers: SpaceNumbers | null = null
let isLoading = false
let message: string | null = null
const listeners = new Set<() => void>()
/** Whose pictures are on the canvas: the board or the maximized frame. */
let owner: object | null = null

function say(text: string | null, isProblem = false, action?: { label: string; run: () => void }) {
  message = text
  if (isProblem && text) notify({ key: '3d', kind: 'error', text, action })
  else dismiss('3d')
  listeners.forEach(listener => listener())
}

async function load() {
  isLoading = true
  message = LOADING
  try {
    const module = await import('./renderer')
    const { SpaceRenderer } = numbers = module
    const start = () => {
      try {
        renderer?.end()
        renderer = new SpaceRenderer(isWorking => { if (isWorking) start(); else say(STOPPED, true) })
        say(null)
      } catch (error) {
        console.error('[3d] There is no WebGL:', error)
        renderer = null
        say('This browser cannot draw in 3D, because WebGL is missing. Turn on graphics acceleration in its settings, or try another browser.', true)
      }
    }
    start()
  } catch (error) {
    console.error('[3d] Could not load:', error)
    say('The 3D view could not be loaded. Check your connection and reload the page.', true, { label: 'Reload page', run: () => location.reload() })
  }
}

export interface SpacePictures {
  /** Where the pictures are, by the id of their frame. Null when there are none. */
  canvas: HTMLCanvasElement | null
  cells: ReadonlyMap<string, PictureCell>
  /** What writes the numbers of the axes. */
  numbers?: SpaceNumbers | null
  message: string | null
}

const NOTHING: ReadonlyMap<string, PictureCell> = new Map()

/** Draws the 3D frames of one view. `redraw` is called when they can look different. */
export function createSpaceLayer(redraw: () => void) {
  const me = {}
  listeners.add(redraw)
  return {
    draw(wanted: readonly WantedPicture[], settings: PictureSettings): SpacePictures {
      if (wanted.length > 0 && !isLoading) void load()
      // Without a picture it still frees what belonged to deleted frames
      if (!renderer || message !== null) return { canvas: null, cells: NOTHING, message }
      if (wanted.length === 0) {
        if (owner === me || owner === null) renderer.draw([], settings)
        return { canvas: null, cells: NOTHING, message }
      }
      owner = me
      return { canvas: renderer.canvas, cells: renderer.draw(wanted, settings), numbers, message }
    },
    remove() {
      listeners.delete(redraw)
      if (owner === me) owner = null
    },
  }
}

export type SpaceLayer = ReturnType<typeof createSpaceLayer>
