import type { D1Database, Fetcher, KVNamespace, R2Bucket, RateLimit } from '@cloudflare/workers-types'

/** What Cloudflare gives the Worker, as `wrangler.jsonc` names it. */
export interface Bindings {
  DB: D1Database
  /** How the boards look, and the copies of the shared ones. */
  PICTURES: R2Bucket
  /** The weekly copies of the database. */
  BACKUPS: R2Bucket
  /** The tokens of connected apps. The library for OAuth wants this name. */
  OAUTH_KV: KVNamespace
  /** The files of the app. */
  ASSETS: Fetcher
  /** By address, for everybody. */
  VISITOR_LIMIT: RateLimit
  /** The same for shared boards with their pictures, and for connected apps: many people come from the addresses of Claude. */
  VIEW_LIMIT: RateLimit
  /** By account, for everybody who is signed in. */
  USER_LIMIT: RateLimit
  /** By account, for the list of the boards, which reads a row for each. */
  LIST_LIMIT: RateLimit
  /** By address, for the gallery and its search. */
  GALLERY_LIMIT: RateLimit
  /** By address, for what visitors report. */
  REPORT_LIMIT: RateLimit
  /** The origin of the app, for the addresses that others get. */
  APP: string
  /** The origin where Python runs, for the policy of the pages that the Worker makes. */
  SANDBOX: string
  /** The Firebase users who are administrators, with a comma or a space between them. A secret, and missing when there are none. */
  ADMINS?: string
  /** The id of our account at Cloudflare. No secret. */
  ACCOUNT: string
  /** Reads what Cloudflare counts, and nothing else. A secret. Without it the page of the administrators has our own numbers only. */
  STATS_TOKEN?: string
  FIREBASE_PROJECT: string
  /** Public, as every browser gets it too. */
  FIREBASE_KEY: string
}
