import { useSyncExternalStore } from 'react'
import { fits } from '../../store/screen'

/** Whether the window is like this, also after it has changed. */
export const useMedia = (query: string, otherwise = false): boolean => useSyncExternalStore(
  onChange => {
    const list = globalThis.matchMedia?.(query)
    list?.addEventListener('change', onChange)
    return () => list?.removeEventListener('change', onChange)
  },
  () => fits(query, otherwise),
)
