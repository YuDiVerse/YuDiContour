import { parseColour } from '../core/board/colour'

/** The colours of the canvas. They are CSS variables, so the page and the canvas always have the same ones. */
export interface Colours {
  background: string
  /** Of a frame on the board. */
  panel: string
  grid: string
  axis: string
  label: string
  /** The name of the selected frame. */
  text: string
  primary: string
  border: string
  warning: string
  baseI: string
  baseJ: string
  baseK: string
  /** For the frames on the board, the frames in those, and so on. */
  levels: readonly string[]
  /** The light from below, behind everything. */
  glow: string
  /** Of a surface without a colour, from its lowest to its highest points. */
  heights: readonly string[]
  /** The lines of equal height on surfaces. */
  contour: string
  shadow: string
  /** The light from behind on the edges of surfaces. */
  rim: string
}

const LEVELS = 8
const HEIGHTS = 6

export function readColours(element: Element): Colours {
  const style = getComputedStyle(element)
  // The build makes the CSS shorter, so #ffffff arrives as #fff. The code that draws needs every digit
  const colour = (name: string) => parseColour(style.getPropertyValue(`--color-${name}`)) ?? '#808080'
  return {
    background: colour('board'),
    panel: colour('panel'),
    grid: colour('grid-line'),
    axis: colour('axis'),
    label: colour('text-secondary'),
    text: colour('text-primary'),
    primary: colour('primary'),
    border: colour('frame-border'),
    warning: colour('warning'),
    baseI: colour('base-i'),
    baseJ: colour('base-j'),
    baseK: colour('base-k'),
    levels: Array.from({ length: LEVELS }, (_, level) => colour(`level-${level}`)),
    glow: colour('glow'),
    heights: Array.from({ length: HEIGHTS }, (_, step) => colour(`height-${step}`)),
    contour: colour('contour'),
    shadow: colour('shadow'),
    rim: colour('rim'),
  }
}

const known = new Map<string, Colours>()

/** The colours of a theme, also of the one that the page does not have. For a moment the page has it, but the browser shows nothing of that. */
export function coloursOf(theme: 'light' | 'dark'): Colours {
  const root = document.documentElement
  const now = root.dataset.theme
  if (now === theme) return readColours(root)
  let colours = known.get(theme)
  if (!colours) {
    // Without this, every button would begin to change its colour
    root.dataset.still = ''
    root.dataset.theme = theme
    colours = readColours(root)
    root.dataset.theme = now
    readColours(root)
    delete root.dataset.still
    known.set(theme, colours)
  }
  return colours
}
