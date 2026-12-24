import { Suspense, useEffect, useRef } from 'react'
import { useRoute, type Route } from '../store/route'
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
const ExamplesPage = lazyPart('examples', loadPage.examples)
const DocsPage = lazyPart('reference', loadPage.docs)

function MissingPage() {
  return (
    <PageShell>
      <h1 className="pt-16 text-4xl">There is no page here</h1>
      <p className="mt-3 text-text-secondary">The address may have a mistake. Your boards are on the <Link to={{ page: 'home' }} className="link">start page</Link>.</p>
    </PageShell>
  )
}

const TITLES: Record<Exclude<Route['page'], 'board' | 'example'>, string> = {
  home: 'YuDiMath: move the maths and see what it does', examples: 'Examples – YuDiMath', docs: 'Reference – YuDiMath', missing: 'No page here – YuDiMath',
}

function Page({ page }: { page: Route['page'] }) {
  switch (page) {
    case 'home': return <HomePage />
    case 'board': case 'example': return <BoardPage />
    case 'examples': return <ExamplesPage />
    case 'docs': return <DocsPage />
    case 'missing': return <MissingPage />
  }
}

export default function App() {
  const page = useRoute(state => state.route.page)
  const isBoard = page === 'board' || page === 'example'
  const name = useApp(state => (state.isOpen ? state.history.board.settings.name : 'Board'))
  useEffect(() => { document.title = isBoard ? `${name} – YuDiMath` : TITLES[page] }, [isBoard, page, name])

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
