import { readLatex, treeOfLatex } from '../core/formula/latex'
import type { Row } from '../core/formula/row'
import type { Tree } from '../core/formula/tree'

/** The five formulas to write, the ways to write them, and what came out. It stays in this browser. */

export const WAYS = {
  ring: { name: 'Ring and dragging', help: 'Click a symbol or an empty place, and the ring opens. Another click in its middle takes more. Drag a symbol to move it: above or below another one it makes a fraction. The keyboard types nothing here.' },
  typing: { name: 'Only typing', help: 'x^2, 1/2, sqrt, sin, theta, int, sum, matrix. The space bar goes on or out.' },
  both: { name: 'Both together', help: 'Type what is fast to type, and use the ring and dragging for the rest.' },
  mathlive: { name: 'MathLive', help: 'The finished field of another project, to compare our cursor with it.' },
} as const
export type Way = keyof typeof WAYS
export const WAY_NAMES = Object.keys(WAYS) as Way[]

export interface Task { name: string; goal: string; start?: string }
export const TASKS: readonly Task[] = [
  { name: 'A power and a number', goal: 'x^2 + 1' },
  { name: 'Move the parts', start: 'a + bx = y', goal: 'y = bx + a' },
  { name: 'A root in a fraction', goal: String.raw`\frac{\sqrt{a^2 + b^2}}{2}` },
  { name: 'An integral with a fraction', goal: String.raw`\int_0^1 \frac{x^2}{x + 1}\,\mathrm{d}x` },
  { name: 'A 2 by 2 matrix', goal: String.raw`\begin{bmatrix}\cos\theta & -\sin\theta \\ \sin\theta & \cos\theta\end{bmatrix}` },
]

function known<T>(read: T | { problem: string }): T {
  if (typeof read === 'object' && read !== null && 'problem' in read) throw new Error(read.problem)
  return read as T
}
export const goalOf = ({ goal }: Task): Tree => known(treeOfLatex(goal))
export const startOf = ({ start = '' }: Task): Row => known(readLatex(start))

/** What the hand used. */
export type Input = 'mouse' | 'touch' | 'pen' | 'keyboard'
export interface Result { task: number; way: Way; seconds: number; wrong: number; inputs: Input[] }

/** The ways change their places, so that none of them always profits from the practice with the others. */
export function nextRun(results: readonly Result[]): { task: number; way: Way } | null {
  const ways = WAY_NAMES.slice(0, 3)
  for (let task = 0; task < TASKS.length; task++) {
    for (let turn = 0; turn < ways.length; turn++) {
      const way = ways[(task + turn) % ways.length]
      if (!results.some(one => one.task === task && one.way === way)) return { task, way }
    }
  }
  return null
}

const KEY = 'contour-formula-trial'
const isResult = (one: unknown): one is Result => {
  const { task, way, seconds, wrong, inputs } = (one ?? {}) as Partial<Result>
  return TASKS[task ?? -1] !== undefined && WAY_NAMES.includes(way as Way) && Number.isFinite(seconds) && Number.isFinite(wrong) && Array.isArray(inputs)
}
export function storedResults(): Result[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isResult) : []
  } catch {
    return []
  }
}
export function storeResults(results: readonly Result[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(results))
  } catch { /* Then they last until the page closes */ }
}

export const resultText = ({ seconds, wrong }: Result) => `${seconds.toFixed(1)} s, ${wrong} wrong`

/** For a message to the one who decides. */
export function reportOf(results: readonly Result[], device: string): string {
  const lines = TASKS.flatMap((task, index) => WAY_NAMES.flatMap(way => {
    const one = results.find(result => result.task === index && result.way === way)
    return one ? [`${index + 1}. ${task.name} | ${WAYS[way].name} | ${resultText(one)} | ${one.inputs.join(' and ')}`] : []
  }))
  return [device, ...lines].join('\n')
}
