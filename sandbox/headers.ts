/**
 * The headers of the two origins. The development and preview servers use them, and `scripts/hosting.ts`
 * writes the same ones for Cloudflare, so that the tests check the policy that visitors get.
 */

type Headers = Record<string, string>

const policy = (rules: Record<string, string | null>) => Object.entries(rules).filter(([, value]) => value !== null).map(([name, value]) => `${name} ${value}`).join('; ')

const COMMON: Headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }

/**
 * For files that are the same for everybody. WordPress and others show a board in a frame that has no origin of its own,
 * so there even our own pages are strangers to our own files, and may only load what says that all may.
 */
export const FOR_ALL: Headers = { 'Access-Control-Allow-Origin': '*' }

/**
 * The code of strangers runs here. It reaches the files of this origin and nothing else. `place`: the origin of the app,
 * which may show this page, or the one of the sandbox itself, for boards in the pages of others. The browser would ask
 * of every page around that one whether it may show it, and some have no origin that a rule could name. So it has no rule.
 * It names its own origin, because `'self'` means nothing without one, and the worker can only start from an address with
 * its code in it there. That worker has the policy of this page.
 */
export const sandboxHeaders = (place: { app: string } | { embeddedAt: string }): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    ...'app' in place
      ? { 'script-src': "'self' 'wasm-unsafe-eval'", 'worker-src': "'self'", 'connect-src': "'self'" }
      : { 'script-src': `'self' ${place.embeddedAt} 'wasm-unsafe-eval'`, 'worker-src': `'self' ${place.embeddedAt} data:`, 'connect-src': `'self' ${place.embeddedAt}` },
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': 'app' in place ? place.app : null,
  }),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(), usb=(), serial=(), bluetooth=(), payment=()',
  // The page of the app may show it. Others can only load what has `FOR_ALL` too
  'Cross-Origin-Resource-Policy': 'same-site',
})

/** The page of the sandbox for boards in the pages of others. */
export const EMBED_PAGE = '/embed'

/** The emulator does the work of both. It has the third port after the one of the app. */
export const emulatorOf = (appPort: number) => `http://127.0.0.1:${appPort + 3}`

/** `signInPage`: the page of Firebase that helps to sign in. */
export const appHeaders = (sandboxOrigin: string, signInPage: string): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    // The window for signing in talks to its page with a script of Google. Not the whole host, which has many others
    'script-src': "'self' https://apis.google.com/js/api.js https://apis.google.com/_/scs/",
    // KaTeX and React set positions as style attributes
    'style-src': "'self' 'unsafe-inline'",
    'img-src': "'self' data: blob:",
    'font-src': "'self' data:",
    // The assistant asks the AI provider of the user, who can type any address with https or a model on this computer.
    // Firebase is one of them too. So nothing here stops a script that got into the page: `script-src` has to
    'connect-src': "'self' https: http://localhost:* http://127.0.0.1:*",
    'frame-src': `${sandboxOrigin} ${signInPage}`,
    'object-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': "'none'",
  }),
})

/**
 * For the pages of shared boards. Nobody signs in there, so they reach nothing but our own files and the sandbox.
 * `embeddedAt`: the origin of the app, when others may put the page into theirs, see `sandboxHeaders`.
 */
export const viewerHeaders = (sandboxOrigin: string, embeddedAt: string | null): Headers => {
  const own = embeddedAt === null ? "'self'" : `'self' ${embeddedAt}`
  return {
    ...COMMON,
    'Content-Security-Policy': policy({
      'default-src': "'none'",
      'script-src': own,
      'style-src': `${own} 'unsafe-inline'`,
      'img-src': `${own} data: blob:`,
      'font-src': `${own} data:`,
      'connect-src': own,
      'frame-src': sandboxOrigin,
      'object-src': "'none'",
      'base-uri': "'none'",
      'form-action': "'none'",
      'frame-ancestors': embeddedAt === null ? "'none'" : null,
    }),
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=(), payment=()',
  }
}
