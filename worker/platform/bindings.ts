import type { D1Database, R2Bucket, RateLimit } from '@cloudflare/workers-types'

/** What Cloudflare gives the Worker, as `wrangler.jsonc` names it. */
export interface Bindings {
  DB: D1Database
  /** How the boards look. */
  PICTURES: R2Bucket
  /** By address, for everybody. */
  VISITOR_LIMIT: RateLimit
  /** By account, for everybody who is signed in. */
  USER_LIMIT: RateLimit
  FIREBASE_PROJECT: string
  /** Public, as every browser gets it too. */
  FIREBASE_KEY: string
}
