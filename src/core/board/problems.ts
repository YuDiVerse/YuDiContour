import type * as z from 'zod/mini'
import type { Frame } from './schema'
import { LIMITS } from './limits'

type Issue = z.core.$ZodIssue

/** `frames[2].origin[0]`, as the place is written in the file. */
const place = (path: readonly PropertyKey[]) =>
  path.map(key => (typeof key === 'number' ? `[${key}]` : `.${String(key).slice(0, 40)}`)).join('').replace(/^\./, '')

const KINDS: Record<string, string> = {
  array: 'a list', object: 'an object', string: 'a text', number: 'a number', int: 'a whole number', tuple: 'a list',
}

function reason(issue: Issue): string {
  switch (issue.code) {
    case 'invalid_type': {
      // JSON has no infinity, but it reads 1e999 as one
      if ('received' in issue && issue.received === 'Infinity') return 'is a number that is too large'
      return `must be ${KINDS[issue.expected] ?? issue.expected}`
    }
    case 'too_small':
      if (issue.origin === 'string') return 'must not be empty'
      return issue.origin === 'array' ? `needs ${issue.minimum} entries` : `must be at least ${issue.minimum}`
    case 'too_big':
      if (issue.origin === 'string') return `must not be longer than ${issue.maximum} characters`
      return issue.origin === 'array' ? `must not have more than ${issue.maximum} entries` : `must be at most ${issue.maximum}`
    case 'invalid_value': return `must be ${issue.values.map(value => JSON.stringify(value)).join(' or ')}`
    case 'invalid_format': return 'has characters that are not allowed, or is too long'
    case 'unrecognized_keys': return `has parts that a board does not have: ${issue.keys.slice(0, 3).map(key => key.slice(0, 40)).join(', ')}`
    default: return issue.message || 'is not valid'
  }
}

/** One line for each problem, with its place. */
export const describeIssues = (issues: readonly Issue[], start: readonly PropertyKey[] = []): string[] =>
  issues.map(issue => {
    const where = place([...start, ...issue.path])
    return where ? `${where} ${reason(issue)}` : `The board ${reason(issue)}`
  })

/** What is wrong with the way the frames refer to each other. Each frame alone must be valid already. */
export function structureProblems(frames: readonly Frame[]): string[] {
  const problems: string[] = []
  const byId = new Map<string, Frame>()
  frames.forEach((frame, index) => {
    if (byId.has(frame.id)) problems.push(`frames[${index}].id is used by another frame as well`)
    byId.set(frame.id, frame)
  })
  frames.forEach((frame, index) => {
    if (frame.parentId === null) return
    const parent = byId.get(frame.parentId)
    if (!parent) problems.push(`frames[${index}].parentId names a frame that does not exist`)
    else if (parent.mode === '3d' && frame.mode === '2d') problems.push(`frames[${index}].mode must be "3d", because the frame around it is 3D`)
    else if (parent.coordinates) problems.push('a frame cannot be inside one with bent coordinates, because its own straight axes would have no place there')
    let depth = 1
    for (let next = parent; next; next = next.parentId === null ? undefined : byId.get(next.parentId)) {
      if (next === frame) {
        problems.push(`frames[${index}] is inside itself`)
        return
      }
      if (++depth > LIMITS.depth) {
        problems.push(`frames[${index}] is inside more than ${LIMITS.depth - 1} other frames`)
        return
      }
    }
  })
  return problems
}
