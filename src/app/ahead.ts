import { loadPython } from '../runtime/python'
import { prepare } from './pages'

/** The page is calm by then, and somebody who only passes by has left. */
const CALM_MS = 1500

/** What some browsers say about the connection and the machine. */
interface Hints { connection?: { saveData?: boolean; type?: string }; deviceMemory?: number }

/** Python and the 3D view are large, so nobody gets them unasked who pays for them or has a small machine. */
export function mayLoad(): boolean {
  const { connection, deviceMemory = 8 } = navigator as Hints
  return !connection?.saveData && connection?.type !== 'cellular' && deviceMemory >= 4
}

/** Gets the board and Python while the user still looks at another page, so that the first example moves at once. */
export function loadAhead(): () => void {
  if (!mayLoad()) return () => {}
  const timer = setTimeout(() => {
    prepare({ page: 'board', id: null })
    loadPython()
  }, CALM_MS)
  return () => clearTimeout(timer)
}
