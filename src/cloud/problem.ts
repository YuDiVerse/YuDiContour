import type { ApiProblem } from './api'

/** The rest of `api.ts` loads only when the server is asked for something. */
export const isApiProblem = (error: unknown): error is ApiProblem => error instanceof Error && error.name === 'ApiProblem'
