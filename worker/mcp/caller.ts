import type { User } from '../platform/users'

/** What an app may do, as its token says it. */
export const SCOPES = { read: 'boards:read', write: 'boards:write' } as const

/** Who is behind a request to the MCP server. */
export interface Caller {
  user: User
  /** Which one of the apps of this user. */
  connection: string
  canWrite: boolean
}
