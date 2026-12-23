import { applyToDirection, compose, type Affine } from './affine'
import { scale, subtract, type Vec } from './vec'

/** What a frame shows of its own coordinates: `center` is drawn at the origin, `zoom` times larger. */
export interface View<V extends Vec> {
  readonly center: V
  readonly zoom: number
}

export interface Frame<V extends Vec> {
  /** Where the frame lies in the coordinates of the frame around it, or on the board. */
  readonly placement: Affine<V>
  readonly view: View<V>
}

/** From the frame's coordinates to the ones around it: `p = origin + zoom·B·(c - center)`. */
export function contentTransform<V extends Vec>({ placement, view }: Frame<V>): Affine<V> {
  const basis = placement.basis.map(vector => scale(vector, view.zoom))
  return {
    origin: subtract(placement.origin, applyToDirection({ origin: placement.origin, basis }, view.center)),
    basis,
  }
}

/**
 * From the coordinates of the last frame to the outer space. The list starts with the outermost
 * frame, and `outer` is where that frame lies, for example the way from the board to the screen.
 * Each frame lies in the coordinates of the one before it, so this is a plain product of matrices.
 */
export function chainTransform<V extends Vec>(frames: readonly Frame<V>[], outer: Affine<V>): Affine<V> {
  return frames.reduce((transform, frame) => compose(transform, contentTransform(frame)), outer)
}

/** The view with another zoom that keeps `fixed` (in the frame's coordinates) at the same place. */
export function zoomAt<V extends Vec>(view: View<V>, fixed: V, zoom: number): View<V> {
  return { zoom, center: subtract(fixed, scale(subtract(fixed, view.center), view.zoom / zoom)) }
}
