/**
 * The headers of the two origins. The development and preview servers use them, and `scripts/hosting.ts`
 * writes the same ones for Cloudflare, so that the tests check the policy that visitors get.
 */

type Headers = Record<string, string>

const policy = (rules: Record<string, string>) => Object.entries(rules).map(([name, value]) => `${name} ${value}`).join('; ')

const COMMON: Headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }

/**
 * The code of strangers runs here. It reaches the files of this origin and nothing else. `parents`: who may show it. The
 * browser asks that of every page around it, so the one for boards in the pages of others allows all.
 */
export const sandboxHeaders = (parents: string): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    'script-src': "'self' 'wasm-unsafe-eval'",
    'worker-src': "'self'",
    'connect-src': "'self'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': parents,
  }),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(), usb=(), serial=(), bluetooth=(), payment=()',
  // The page of the app may show it, and nobody else may load its files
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

/** For the pages of shared boards. Nobody signs in there, so they reach nothing but our own files and the sandbox. */
export const viewerHeaders = (sandboxOrigin: string, parents: "'none'" | '*'): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    'script-src': "'self'",
    'style-src': "'self' 'unsafe-inline'",
    'img-src': "'self' data: blob:",
    'font-src': "'self' data:",
    'connect-src': "'self'",
    'frame-src': sandboxOrigin,
    'object-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': parents,
  }),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=(), payment=()',
})
