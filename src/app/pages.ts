import type { Route } from '../store/route'

/** Each page is a download of its own, so the first one is there soon. */
export const loadPage = {
  home: () => import('../features/home/HomePage'),
  boards: () => import('../features/home/BoardsPage'),
  board: () => import('../features/board/BoardPage'),
  examples: () => import('../features/home/HomePage'),
  docs: () => import('../features/docs/DocsPage'),
}

/** Starts the download of a page before React asks for it. */
export function prepare({ page }: Route): void {
  if (page === 'missing') return
  // The page itself tells the user when this does not work
  loadPage[page === 'example' ? 'board' : page]().catch(() => {})
}
