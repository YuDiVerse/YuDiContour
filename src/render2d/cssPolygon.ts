import type { Vec2 } from '../core/math/vec'

/** An area of the screen as a `clip-path` for an element whose corner is at `corner`. An empty area hides all of it. */
export const cssPolygon = (area: readonly Vec2[], [left, top]: Vec2): string => area.length === 0
  ? 'inset(100%)'
  : `polygon(${area.map(([x, y]) => `${(x - left).toFixed(1)}px ${(y - top).toFixed(1)}px`).join()})`
