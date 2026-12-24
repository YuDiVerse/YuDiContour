import { createApp } from './app'
import type { Bindings } from './platform/bindings'
import { readClaims } from './token'

/**
 * The Worker for development and for the browser tests. The emulator of Firebase does not sign its
 * tokens, so this file accepts them without a signature. It is an entry of its own, which no deploy
 * uses: the code that skips the check does not exist in the real Worker.
 */
export default {
  fetch(request: Request, env: Bindings & { EMULATOR: string }): Promise<Response> {
    // Firebase has no real projects with this beginning
    if (!env.FIREBASE_PROJECT.startsWith('demo-')) throw new Error('This Worker is only for the emulator')
    return createApp({
      firebase: `${env.EMULATOR}/identitytoolkit.googleapis.com`,
      readToken: async (token, project) => readClaims(token.split('.')[1] ?? '', project, Date.now() / 1000),
    }).fetch(request, env)
  },
}
