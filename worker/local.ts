import type { ExecutionContext } from '@cloudflare/workers-types'
import { createApp } from './app'
import type { Bindings } from './platform/bindings'
import { readClaims } from './token'

/**
 * The Worker for development and for the browser tests. The emulator of Firebase does not sign its
 * tokens, so this file accepts them without a signature. It is an entry of its own, which no deploy
 * uses: the code that skips the check does not exist in the real Worker.
 */
export default {
  fetch(request: Request, env: Bindings & { EMULATOR: string }, execution: ExecutionContext): Promise<Response> {
    // Firebase has no real projects with this beginning
    if (!env.FIREBASE_PROJECT.startsWith('demo-')) throw new Error('This Worker is only for the emulator')
    const readToken = async (token: string, project: string) => readClaims(token.split('.')[1] ?? '', project, Date.now() / 1000)
    // The emulator makes up the ids of its users, so here an address says who is an administrator
    return createApp({ firebase: `${env.EMULATOR}/identitytoolkit.googleapis.com`, readToken })
      .fetch(request, { ...env, ADMINS: adminIn(request) }, execution)
  },
}

function adminIn(request: Request): string {
  try {
    const { email, sub } = JSON.parse(atob((request.headers.get('Authorization')?.split('.')[1] ?? '').replaceAll('-', '+').replaceAll('_', '/'))) as { email?: string; sub?: string }
    return email === 'admin@example.com' && sub ? sub : ''
  } catch {
    return ''
  }
}
