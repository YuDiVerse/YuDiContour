/**
 * The headers of the two origins. The development and preview servers use them, and `scripts/hosting.ts`
 * writes the same ones for Cloudflare, so that the tests check the policy that visitors get.
 */

type Headers = Record<string, string>

const policy = (rules: Record<string, string>) => Object.entries(rules).map(([name, value]) => `${name} ${value}`).join('; ')

const COMMON: Headers = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }

/** The code of strangers runs here. It reaches the files of this origin and nothing else. */
export const sandboxHeaders = (appOrigins: string): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    'script-src': "'self' 'wasm-unsafe-eval'",
    'worker-src': "'self'",
    'connect-src': "'self'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': appOrigins,
  }),
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=(), usb=(), serial=(), bluetooth=(), payment=()',
  // The page of the app may show it, and nobody else may load its files
  'Cross-Origin-Resource-Policy': 'same-site',
})

/** What the sign-in of Firebase has to reach. */
export interface SignInOrigins { page: string; api: string }
export const FIREBASE_API = 'https://identitytoolkit.googleapis.com https://securetoken.googleapis.com'
/** The emulator does the work of both. It has the third port after the one of the app. */
export const emulatorOf = (appPort: number) => `http://127.0.0.1:${appPort + 3}`

export const appHeaders = (sandboxOrigin: string, signIn: SignInOrigins): Headers => ({
  ...COMMON,
  'Content-Security-Policy': policy({
    'default-src': "'none'",
    // The window for signing in talks to its page with a script of Google. Not the whole host, which has many others
    'script-src': "'self' https://apis.google.com/js/api.js https://apis.google.com/_/scs/",
    // KaTeX and React set positions as style attributes
    'style-src': "'self' 'unsafe-inline'",
    'img-src': "'self' data: blob:",
    'font-src': "'self' data:",
    'connect-src': `'self' ${signIn.api}`,
    'frame-src': `${sandboxOrigin} ${signIn.page}`,
    'object-src': "'none'",
    'base-uri': "'none'",
    'form-action': "'none'",
    'frame-ancestors': "'none'",
  }),
})
