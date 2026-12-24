import { create } from 'zustand'

/**
 * Whether somebody signed in on this browser and did not sign out. Only a hint for the texts, so that no
 * page has to load Firebase to know it. The account page finds out whether it is still true.
 */

const KEY = 'contour-signed-in'

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) === 'yes'
  } catch {
    return false
  }
}

export const useWasSignedIn = create<{ was: boolean }>(() => ({ was: stored() }))

export function rememberSignedIn(was: boolean): void {
  useWasSignedIn.setState({ was })
  try {
    if (was) localStorage.setItem(KEY, 'yes')
    else localStorage.removeItem(KEY)
  } catch { /* Storage can be blocked. Then the hint lasts until the page closes */ }
}
