import { Suspense, useEffect, useRef } from 'react'
import { isBoardPage, useRoute, type BoardPageName, type Route } from '../store/route'
import { useApp } from '../store/state'
import ErrorBoundary from '../ui/ErrorBoundary'
import { lazyPart } from '../ui/lazyPart'
import Link from '../ui/Link'
import { loadAhead } from './ahead'
import Dialogs from './Dialogs'
import Notices from './Notices'
import PageShell from './PageShell'
import { loadPage } from './pages'

const BoardPage = lazyPart('board', loadPage.board)
const HomePage = lazyPart('start page', loadPage.home)
const BoardsPage = lazyPart('list of boards', loadPage.boards)
const DocsPage = lazyPart('reference', loadPage.docs)
const HelpPage = lazyPart('help', loadPage.help)
const TermsPage = lazyPart('terms of use', loadPage.terms)
const PrivacyPage = lazyPart('privacy policy', loadPage.privacy)
const GalleryPage = lazyPart('gallery', loadPage.gallery)
const AdminPage = lazyPart('page for administrators', loadPage.admin)
const AccountPage = lazyPart('account', loadPage.account)
const SetupPage = lazyPart('page about other apps', loadPage.connect)
const AuthorizePage = lazyPart('page to connect an app', loadPage.authorize)

function MissingPage() {
  return (
    <PageShell>
      <h1 className="pt-16 text-5xl max-sm:text-4xl">There is no page here</h1>
      <p className="mt-4 text-text-secondary">The address may have a mistake. Everything of yours is in <Link to={{ page: 'boards' }} className="link">My boards</Link>.</p>
    </PageShell>
  )
}

const TITLES: Record<Exclude<Route['page'], BoardPageName>, string> = {
  home: 'Contour: maths you can move', lessons: 'Lessons – Contour', examples: 'Examples – Contour', boards: 'My boards – Contour', gallery: 'Gallery – Contour', docs: 'Reference – Contour', help: 'Help – Contour', terms: 'Terms of use – Contour', privacy: 'Privacy – Contour', admin: 'Administration – Contour', account: 'Account – Contour', connect: 'Contour in Claude and other apps', authorize: 'Connect an app – Contour', missing: 'No page here – Contour',
}

function Page({ page }: { page: Route['page'] }) {
  switch (page) {
    // The lessons and the examples are the lower part of the start page
    case 'home': case 'lessons': case 'examples': return <HomePage />
    case 'boards': return <BoardsPage />
    case 'board': case 'example': case 'lesson': return <BoardPage />
    case 'docs': return <DocsPage />
    case 'help': return <HelpPage />
    case 'terms': return <TermsPage />
    case 'privacy': return <PrivacyPage />
    case 'gallery': return <GalleryPage />
    case 'admin': return <AdminPage />
    case 'account': return <AccountPage />
    case 'connect': return <SetupPage />
    case 'authorize': return <AuthorizePage />
    case 'missing': return <MissingPage />
  }
}

export default function App() {
  const page = useRoute(state => state.route.page)
  const isBoard = isBoardPage(page)
  const name = useApp(state => (state.isOpen ? state.history.board.settings.name : 'Board'))
  useEffect(() => { document.title = isBoardPage(page) ? `${name} – Contour` : TITLES[page] }, [page, name])

  useEffect(() => (isBoard ? undefined : loadAhead()), [isBoard])

  // A screen reader goes on at the top of the new page, and the keys belong to it
  const last = useRef(page)
  useEffect(() => {
    if (last.current === page) return
    last.current = page
    if (!location.hash) document.querySelector<HTMLElement>('main')?.focus()
  }, [page])

  return (
    <ErrorBoundary>
      <Suspense fallback={<p role="status" className="h-full flex items-center justify-center text-text-secondary">Loading…</p>}>
        <Page page={page} />
      </Suspense>
      <Notices />
      <Dialogs />
    </ErrorBoundary>
  )
}
