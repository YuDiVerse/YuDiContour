import type { Parameter } from '../core/board/schema'

export const slider = (name: string, value: number, min: number, max: number, step: number): Parameter => ({ name, value, min, max, step })
