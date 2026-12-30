import { isBoardPage, type Route } from '../store/route'

/** Each page is a download of its own, so the first one is there soon. */
export const loadPage = {
  home: () => import('../features/home/HomePage'),
  boards: () => import('../features/home/BoardsPage'),
  board: () => import('../features/board/BoardPage'),
  lessons: () => import('../features/home/HomePage'),
  examples: () => import('../features/home/HomePage'),
  docs: () => import('../features/docs/DocsPage'),
  help: () => import('../features/help/HelpPage'),
  terms: () => import('../features/help/TermsPage'),
  privacy: () => import('../features/help/PrivacyPage'),
  gallery: () => import('../features/gallery/GalleryPage'),
  admin: () => import('../features/admin/AdminPage'),
  account: () => import('../features/account/AccountPage'),
  connect: () => import('../features/account/SetupPage'),
  authorize: () => import('../features/account/AuthorizePage'),
}

/** Starts the download of a page before React asks for it. */
export function prepare({ page }: Route): void {
  if (page === 'missing') return
  // The page itself tells the user when this does not work
  loadPage[isBoardPage(page) ? 'board' : page]().catch(() => {})
}
