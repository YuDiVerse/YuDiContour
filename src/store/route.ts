import { create } from 'zustand'

/** The pages of the app and their addresses. */
export type Route =
  | { page: 'home' }
  /** Null: a new board, which gets its own address when it is saved for the first time. */
  | { page: 'board'; id: string | null }
  | { page: 'examples' }
  /** A board made from an example. It is not saved before the user changes something. */
  | { page: 'example'; name: string }
  | { page: 'docs' }
  | { page: 'missing' }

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
  if (first === 'docs' && second === undefined) return { page: 'docs' }
  return { page: 'missing' }
}

export function pathOf(route: Route): string {
  switch (route.page) {
    case 'board': return `${BASE}/board/${route.id ?? 'new'}`
    case 'examples': return `${BASE}/examples`
    case 'example': return `${BASE}/examples/${route.name}`
    case 'docs': return `${BASE}/docs`
    default: return `${BASE}/`
  }
}

export const useRoute = create<{ route: Route }>(() => ({ route: readPath(location.pathname) }))

export const routeNow = () => useRoute.getState().route

/** Every visit of a new board is another board, so the same address can be opened again. */
export function navigate(route: Route, hash = ''): void {
  history.pushState(null, '', pathOf(route) + hash)
  useRoute.setState({ route: { ...route } })
  if (!hash) globalThis.scrollTo?.(0, 0)
}

/** The page stays, and only its address changes. */
export function replaceRoute(route: Route): void {
  history.replaceState(null, '', pathOf(route))
  useRoute.setState({ route })
}

/** Follows the back button of the browser. */
export const startRoutes = () => window.addEventListener('popstate', () => useRoute.setState({ route: readPath(location.pathname) }))
