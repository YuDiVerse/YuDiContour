import { create } from 'zustand'
import type { BuilderName } from '../core/code/builders'

/** The pages of the app and their addresses. */
export type Route =
  | { page: 'home' }
  /** Everything that is saved in this browser. */
  | { page: 'boards' }
  /** Null: a new board, which gets its own address when it is saved for the first time. */
  | { page: 'board'; id: string | null; /** The form that a new board starts with. */ tool?: BuilderName }
  | { page: 'examples' }
  /** A board made from an example. It is not saved before the user changes something. */
  | { page: 'example'; name: string; /** Sliders that start with another value. */ values?: Readonly<Record<string, number>> }
  | { page: 'lessons' }
  /** A board with steps, see `src/examples/lessons`. It is not saved before the user changes something either. */
  | { page: 'lesson'; name: string }
  | { page: 'docs' }
  /** The first steps, and the questions that people have. */
  | { page: 'help' }
  | { page: 'terms' }
  | { page: 'privacy' }
  /** The public boards of everybody. */
  | { page: 'gallery' }
  /** For the administrators: what waits for them, and what they can turn off. */
  | { page: 'admin' }
  /** Signing in, and the account of who is signed in. */
  | { page: 'account' }
  /** How to use the boards from Claude and other apps. */
  | { page: 'connect' }
  /** An app asks whether it may use the boards. The question is in the rest of the address, see `connecting.ts`. */
  | { page: 'authorize' }
  | { page: 'missing' }

/** The pages that show a board. */
export type BoardPageName = 'board' | 'example' | 'lesson'
export const isBoardPage = (page: Route['page']): page is BoardPageName => page === 'board' || page === 'example' || page === 'lesson'

/** Without the slash at the end. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')
const PART = /^[A-Za-z0-9_-]{1,64}$/

export function readPath(path: string): Route {
  if (!path.startsWith(BASE)) return { page: 'missing' }
  const [first = '', second, ...more] = path.slice(BASE.length).split('/').filter(Boolean)
  const isLong = more.length > 0 || (second !== undefined && !PART.test(second))
  if (first === '') return { page: 'home' }
  if (first === 'board' && second && !isLong) return { page: 'board', id: second === 'new' ? null : second }
  if (first === 'examples' && !isLong) return second ? { page: 'example', name: second } : { page: 'examples' }
  if (first === 'lessons' && !isLong) return second ? { page: 'lesson', name: second } : { page: 'lessons' }
  if (first === 'docs' && second === undefined) return { page: 'docs' }
  if (first === 'help' && second === undefined) return { page: 'help' }
  if (first === 'terms' && second === undefined) return { page: 'terms' }
  if (first === 'privacy' && second === undefined) return { page: 'privacy' }
  if (first === 'boards' && second === undefined) return { page: 'boards' }
  if (first === 'gallery' && second === undefined) return { page: 'gallery' }
  if (first === 'admin' && second === undefined) return { page: 'admin' }
  if (first === 'account' && second === undefined) return { page: 'account' }
  if (first === 'connect' && second === undefined) return { page: 'connect' }
  if (first === 'authorize' && second === undefined) return { page: 'authorize' }
  return { page: 'missing' }
}

export function pathOf(route: Route): string {
  switch (route.page) {
    case 'board': return `${BASE}/board/${route.id ?? 'new'}`
    case 'boards': return `${BASE}/boards`
    case 'examples': return `${BASE}/examples`
    case 'example': return `${BASE}/examples/${route.name}`
    case 'lessons': return `${BASE}/lessons`
    case 'lesson': return `${BASE}/lessons/${route.name}`
    case 'docs': return `${BASE}/docs`
    case 'help': return `${BASE}/help`
    case 'terms': return `${BASE}/terms`
    case 'privacy': return `${BASE}/privacy`
    case 'gallery': return `${BASE}/gallery`
    case 'admin': return `${BASE}/admin`
    case 'account': return `${BASE}/account`
    case 'connect': return `${BASE}/connect`
    case 'authorize': return `${BASE}/authorize`
    default: return `${BASE}/`
  }
}

export const useRoute = create<{ route: Route }>(() => ({ route: readPath(location.pathname) }))

export const routeNow = () => useRoute.getState().route

/** Every visit of a new board is another board, so the same address can be opened again. */
export function navigate(route: Route, hash = ''): void {
  history.pushState(null, '', pathOf(route) + hash)
  useRoute.setState({ route: { ...route } })
  // Without the smooth way that links on a page have
  if (!hash) globalThis.scrollTo?.({ top: 0, behavior: 'instant' })
}

/** The page stays, and only its address changes. */
export function replaceRoute(route: Route): void {
  history.replaceState(null, '', pathOf(route))
  useRoute.setState({ route })
}

/** Follows the back button of the browser. */
export const startRoutes = () => window.addEventListener('popstate', () => useRoute.setState({ route: readPath(location.pathname) }))
