import type { D1Database, Fetcher, R2Bucket, RateLimit } from '@cloudflare/workers-types'

/** What Cloudflare gives the Worker, as `wrangler.jsonc` names it. */
export interface Bindings {
  DB: D1Database
  /** How the boards look, and the copies of the shared ones. */
  PICTURES: R2Bucket
  /** The files of the app. */
  ASSETS: Fetcher
  /** By address, for everybody. */
  VISITOR_LIMIT: RateLimit
  /** The same for shared boards and their pictures. */
  VIEW_LIMIT: RateLimit
  /** By account, for everybody who is signed in. */
  USER_LIMIT: RateLimit
  /** By address, for what visitors report. */
  REPORT_LIMIT: RateLimit
  /** The origin where Python runs, for the policy of the pages that the Worker makes. */
  SANDBOX: string
  /** The Firebase users who are administrators, with a comma or a space between them. A secret, and missing when there are none. */
  ADMINS?: string
  FIREBASE_PROJECT: string
  /** Public, as every browser gets it too. */
  FIREBASE_KEY: string
}
