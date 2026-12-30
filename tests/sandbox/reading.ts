import { expect } from 'vitest'
import { axesOf } from '../../bench/cases'
import type { Session } from '../../sandbox/session'
import type { SceneObject } from '../../src/core/board/scene'
import { VIEW_2D, VIEW_3D } from './python'

/** Runs code for a frame and reads what its last line gives. */

export type Value = number | string | null | Value[] | { [key: string]: Value }

/** Runs code for a frame. `value` is the expression in its last line. */
export function runAndRead(session: Session, code: string, mode: '2d' | '3d' = '2d') {
  const lines = code.split('\n')
  const last = lines.pop()
  const reader = `
import json
def plain(value):
    if value is None or isinstance(value, (str, bool)): return value
    # Something that was drawn, which play() can change
    if type(value).__name__ == 'Drawn': return None
    if isinstance(value, dict): return {key: plain(one) for key, one in value.items()}
    if hasattr(value, 'tolist'): value = value.tolist()
    if isinstance(value, (list, tuple)): return [plain(one) for one in value]
    return 'nan' if value != value else float(value)
`
  const view = mode === '2d' ? VIEW_2D : VIEW_3D
  const { error, output, scene, warnings } = session.run({ id: 1, frame: 'f', code: `${reader}\n${lines.join('\n')}\nprint(json.dumps(plain(${last})))`, sliders: {}, axes: axesOf(view), view, draft: false })
  expect(error, code).toBeNull()
  return { value: JSON.parse(output) as Value, scene, warnings }
}

/** Compares numbers with an error that is allowed, also inside of lists. */
export function expectNear(found: Value, wanted: Value, allowed: number, code: string, isRelative = false) {
  if (typeof wanted === 'number') {
    expect(typeof found, code).toBe('number')
    expect(Math.abs(found as number - wanted), `${code}: ${found as number} and not ${wanted}`).toBeLessThanOrEqual(allowed * (isRelative ? Math.abs(wanted) : Math.max(1, Math.abs(wanted))))
  } else if (Array.isArray(wanted)) {
    expect(found, code).toHaveLength(wanted.length)
    wanted.forEach((one, index) => expectNear((found as Value[])[index], one, allowed, code, isRelative))
  } else if (wanted !== null && typeof wanted === 'object') {
    for (const [key, one] of Object.entries(wanted)) expectNear((found as Record<string, Value>)[key], one, allowed, `${code} ${key}`, isRelative)
  } else expect(found, code).toBe(wanted)
}

export type Drawn = SceneObject
export const only = <T extends Drawn['type']>(scene: readonly Drawn[], type: T) => scene.filter((one): one is Extract<Drawn, { type: T }> => one.type === type)
export function pointsOf({ points, dimension }: { points: Float64Array; dimension: 2 | 3 }): number[][] {
  return Array.from({ length: points.length / dimension }, (_, index) => [...points.slice(index * dimension, (index + 1) * dimension)])
}
