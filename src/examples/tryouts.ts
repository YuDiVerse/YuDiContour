import { DOCUMENTED } from '../core/code/drawing'
import { needsCoordinates, needsSpace } from '../core/code/reference'
import { newBoard, newFrame, newId } from '../core/board/create'
import type { Board } from '../core/board/schema'

/** The examples of the reference page as boards. Their addresses are `/examples/try-plot` and so on, without the dot of a method. */

const PREFIX = 'try-'
export const tryoutName = (name: string) => PREFIX + name.replace('.', '-')

/** The examples that one frame can show. Those of a surface are alternatives, so only the first one is drawn. */
const codeOf = ([first, ...rest]: readonly string[]) => [first, ...rest.map(text => text.replace(/^/gm, '# '))].join('\n')

export function tryoutBoard(address: string): Board | null {
  const one = DOCUMENTED.find(({ name }) => tryoutName(name) === address)
  if (!one || one.examples.length === 0) return null
  const { name } = one
  return {
    ...newBoard(newId(), `Trying ${name}`),
    frames: [newFrame({
      id: newId(), name, parentId: null, mode: needsSpace(one) ? '3d' : '2d', origin: [0, 0, 0],
      bounds: { x: -6, y: -4, width: 12, height: 8 }, code: codeOf(one.examples),
      ...(needsCoordinates(one) && { coordinates: { type: 'polar' } }),
    })],
  }
}
