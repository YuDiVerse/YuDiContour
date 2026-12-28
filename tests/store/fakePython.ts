import { vi } from 'vitest'
import type { Scene } from '../../src/core/board/scene'
import type { PythonStatus, RunResult } from '../../src/runtime/python'
import type { DataRequest, RunRequest } from '../../src/runtime/protocol'

/** Stands in for `src/runtime/python`, which needs a worker. The tests in `sandbox` and `e2e` use the real one. */

type Result = Extract<RunResult, { type: 'result' }>

export const done = (scene: Scene = [], parts: Partial<Result> = {}): Result =>
  ({ type: 'result', id: 0, scene, warnings: [], output: '', error: null, rounds: 0, ...parts })
export const failed = (message: string, line: number | null = 1): Result =>
  done([], { error: { message, line, details: `Traceback\n${message}` } })
export const stopped = (message = 'Stopped'): RunResult => ({ type: 'stopped', reason: 'user', message })

let status: PythonStatus = { state: 'ready' }
const listeners = new Set<() => void>()
export function setStatus(next: PythonStatus) {
  status = next
  listeners.forEach(listener => listener())
}

type Run = (request: Omit<RunRequest, 'type'>, onProgress?: (text: string | null) => void) => Promise<RunResult>

export const python = {
  pythonStatus: () => status,
  onPythonStatus: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
  loadPython: vi.fn(),
  renewPython: vi.fn(),
  stopPython: vi.fn(),
  forgetFrame: vi.fn(),
  runPython: vi.fn<Run>(async () => done()),
  samplePython: vi.fn<(request: { frame: string }) => Promise<unknown>>(async () => null),
  locateInPython: vi.fn<(request: { frame: string; at: readonly number[] }) => Promise<number[][] | null>>(async () => null),
  hasTable: vi.fn<(hash: string) => boolean>(() => true),
  giveTable: vi.fn<(table: Omit<DataRequest, 'type'>) => void>(),
}
