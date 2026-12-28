import { create } from 'zustand'

/**
 * Which moment of the animations is shown. All frames of a board share one time, and one that ends earlier waits at its end.
 * `playing.ts` moves it.
 */
export interface Playing {
  /** In seconds. Null is the end, which is what a board shows as long as nobody plays it. */
  time: number | null
  /** 0 stands still. */
  direction: -1 | 0 | 1
  speed: Speed
  repeats: boolean
  /** Somebody has played it or gone to another moment, since the board opened. */
  wasUsed: boolean
  /** The pictures of another step are on their way, and the player stays there until it is known if they move. */
  isComing: boolean
}

export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const
export type Speed = typeof SPEEDS[number]

export const usePlaying = create<Playing>(() => ({ time: null, direction: 0, speed: 1, repeats: false, wasUsed: false, isComing: false }))
