import { create } from 'zustand'

/**
 * The account that somebody signed in to on this browser. It says which boards to show, also without a
 * connection, and nobody without an account has to load Firebase. It proves nothing: the server looks at the token.
 */

const KEY = 'contour-account'

function stored(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export const useSignedIn = create<{ accountId: string | null }>(() => ({ accountId: stored() }))
export const accountIdNow = () => useSignedIn.getState().accountId

export function rememberSignedIn(accountId: string | null): void {
  if (accountId !== accountIdNow()) useSignedIn.setState({ accountId })
  try {
    if (accountId !== null) localStorage.setItem(KEY, accountId)
    else localStorage.removeItem(KEY)
  } catch { /* Storage can be blocked. Then it lasts until the page closes */ }
}

/** Follows the other tabs. Called once. */
export const followSignedIn = () => window.addEventListener('storage', ({ key }) => {
  if (key === KEY || key === null) useSignedIn.setState({ accountId: stored() })
})
