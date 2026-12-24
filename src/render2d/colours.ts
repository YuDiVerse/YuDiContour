/** The colours of the canvas. They are CSS variables, so the page and the canvas always have the same ones. */
export interface Colours {
  background: string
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
}

const LEVELS = 8

export function readColours(element: Element): Colours {
  const style = getComputedStyle(element)
  const colour = (name: string) => style.getPropertyValue(`--color-${name}`).trim()
  return {
    background: colour('board'),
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
  }
}
