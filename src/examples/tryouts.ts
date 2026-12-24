import { DRAWING_FUNCTIONS } from '../core/code/drawing'
import { newBoard, newFrame, newId } from '../core/board/create'
import type { Board } from '../core/board/schema'

/** The examples of the reference page as boards. Their addresses are `/examples/try-plot` and so on. */

const PREFIX = 'try-'
export const tryoutName = (name: string) => PREFIX + name

/** Surfaces and volumes need space. */
const needsSpace = (code: string) => /^plot_(surface|implicit_3d)\b/.test(code)

/** The examples that one frame can show. Those of a surface are alternatives, so only the first one is drawn. */
function tryoutCode(name: string): string | null {
  const examples = DRAWING_FUNCTIONS.find(one => one.name === name)?.examples
  if (!examples?.length) return null
  const [first, ...rest] = examples
  return [first, ...rest.map(line => `# ${line}`)].join('\n')
}

export function tryoutBoard(address: string): Board | null {
  const name = address.startsWith(PREFIX) ? address.slice(PREFIX.length) : ''
  const code = tryoutCode(name)
  if (code === null) return null
  return {
    ...newBoard(newId(), `Trying ${name}`),
    frames: [newFrame({
      id: newId(), name, parentId: null, mode: needsSpace(code) ? '3d' : '2d', origin: [0, 0, 0],
      bounds: { x: -6, y: -4, width: 12, height: 8 }, code,
    })],
  }
}
