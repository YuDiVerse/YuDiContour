import { applyToDirection, compose, type Affine } from './affine'
import { add, scale, subtract, type Vec } from './vec'

/** What a frame shows of its own coordinates: `center` is drawn at the origin, `zoom` times larger. */
export interface View<V extends Vec> {
  readonly center: V
  readonly zoom: number
}

export interface Frame<V extends Vec> {
  /** Where the frame lies in the space around it, before any pan or zoom. */
  readonly placement: Affine<V>
  readonly view: View<V>
}

/** From the frame's coordinates to the space around it: `p = origin + zoom·B·(c - center)`. */
export function contentTransform<V extends Vec>({ placement, view }: Frame<V>): Affine<V> {
  const basis = placement.basis.map(vector => scale(vector, view.zoom))
  return {
    origin: subtract(placement.origin, applyToDirection({ origin: placement.origin, basis }, view.center)),
    basis,
  }
}

/**
 * How the view of a frame moves the things that were placed inside it.
 *
 * Nested frames are placed in the same space as their parent. When the parent is panned or zoomed, a
 * point `q` of that space is drawn at `origin + zoom·(q - origin - B·center)`. This equals "to the
 * parent's coordinates, view, and back", but needs no reverse, so it also works for a flat parent.
 */
export function viewTransform<V extends Vec>({ placement, view }: Frame<V>): Affine<V> {
  const { origin } = placement
  const pan = applyToDirection(placement, view.center)
  return {
    origin: subtract(origin, scale(add(origin, pan), view.zoom)),
    basis: placement.basis.map((_, index) => origin.map((_, row) => (row === index ? view.zoom : 0)) as V),
  }
}

/**
 * From the space in which the children of the last frame are placed to the outer space. The list
 * starts with the outermost frame, and `outer` is where that frame leads, for example to the screen.
 */
export function childSpace<V extends Vec>(frames: readonly Frame<V>[], outer: Affine<V>): Affine<V> {
  return frames.reduce((transform, frame) => compose(transform, viewTransform(frame)), outer)
}

/** From the coordinates of the last frame to the outer space. The list starts with the outermost frame. */
export function chainTransform<V extends Vec>(frames: readonly Frame<V>[], outer: Affine<V>): Affine<V> {
  return compose(childSpace(frames.slice(0, -1), outer), contentTransform(frames[frames.length - 1]))
}

/** The view with another zoom that keeps `fixed` (in the frame's coordinates) at the same place. */
export function zoomAt<V extends Vec>(view: View<V>, fixed: V, zoom: number): View<V> {
  return { zoom, center: subtract(fixed, scale(subtract(fixed, view.center), view.zoom / zoom)) }
}
