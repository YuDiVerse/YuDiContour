type Module = typeof import('./bent')

/** The grids of frames with other coordinates than straight ones. Most boards have none, so they load with the first such frame. */
let module: Module | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

export const loadBentGrids = (): Promise<void> => loading ??= import('./bent').then(loaded => {
  module = loaded
  listeners.forEach(listener => listener())
}, (error: unknown) => {
  // The next picture tries again
  console.error('[board] Could not load the grids of other coordinates:', error)
  loading = null
})

/** Null until they are there. `onBentGrids` tells when. */
export function bentGrids(): Module | null {
  if (!module) void loadBentGrids()
  return module
}

export function onBentGrids(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
