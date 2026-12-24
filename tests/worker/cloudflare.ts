/** What the library for OAuth takes from the runtime of Cloudflare, for tests in Node. */

export class WorkerEntrypoint {}

// It only asks an address of a stranger when this protection is on, as in wrangler.jsonc
Object.assign(globalThis, { Cloudflare: { compatibilityFlags: { global_fetch_strictly_public: true } } })
