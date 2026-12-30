import { pointCount, type Scene, type SceneObject } from '../core/board/scene'
import type { SlowPictures } from './slowly'

/** Which frames have so many points that their picture is built in parts, see `slowly.ts`. */

/** A frame with fewer points is drawn at once. */
const MANY_POINTS = 20_000
/** In the order in which they are drawn. */
export const LARGE_TYPES = ['curve', 'arrows', 'points'] as const
export type Large = Extract<SceneObject, { type: typeof LARGE_TYPES[number] }>
const isLarge = (object: SceneObject): object is Large => (LARGE_TYPES as readonly string[]).includes(object.type)

export const pointsOf = (scene: Scene) => scene.reduce((sum, object) => sum + (isLarge(object) ? pointCount(object) : 0), 0)
export const isSlow = (scene: Scene) => pointsOf(scene) >= MANY_POINTS

export interface Builder {
  begin: SlowPictures['begin']
  /** False: draw it at once. */
  draw(...all: Parameters<SlowPictures['draw']>): boolean
}

/** Loads the builder with the first frame that needs it, because most boards have none. Without a connection the frame is drawn at once. */
export function buildWhenNeeded(redraw: () => void): Builder {
  let builder: SlowPictures | null = null
  let state: 'new' | 'loading' | 'failed' = 'new'
  return {
    begin: shown => builder?.begin(shown),
    draw(...all) {
      if (builder) builder.draw(...all)
      else if (state === 'new') {
        state = 'loading'
        import('./slowly').then(({ SlowPictures }) => { builder = new SlowPictures(redraw) }, () => { state = 'failed' }).finally(redraw)
      }
      return state !== 'failed'
    },
  }
}

/** Whether a picture that is kept was made from the same things. */
export const isSame = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((value, index) => value === b[index])
