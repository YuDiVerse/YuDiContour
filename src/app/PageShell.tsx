import type { ReactNode } from 'react'
import { openDialog } from '../store/ui'
import { useRoute } from '../store/route'
import Icon from '../ui/Icon'
import Link from '../ui/Link'
import Logo from '../ui/Logo'

/** The top and the end of every page that is not a board. */
export default function PageShell({ children }: { children: ReactNode }) {
  const page = useRoute(state => state.route.page)
  const linkTo = (to: 'examples' | 'docs', text: string) => (
    <Link to={{ page: to }} aria-current={page === to ? 'page' : undefined} className="key key-flat aria-[current]:text-primary">{text}</Link>
  )
  return (
    <div className="min-h-full flex flex-col">
      <a href="#content" className="key key-main absolute left-3 -top-20 focus:top-3 z-20">Go to the content</a>
      <header className="sticky top-0 z-10 border-b bg-panel">
        <div className="mx-auto max-w-6xl flex items-center gap-1 px-4 max-sm:px-2 h-14">
          <Link to={{ page: 'home' }} className="flex items-center gap-2.5 mr-auto py-2 text-lg font-bold [font-stretch:115%]"><Logo />YuDiMath</Link>
          <nav aria-label="Pages" className="flex">{linkTo('examples', 'Examples')}{linkTo('docs', 'Reference')}</nav>
          <button className="key key-flat key-icon" onClick={() => openDialog('settings')} aria-label="Settings" title="Settings"><Icon name="settings" /></button>
        </div>
      </header>
      <main id="content" tabIndex={-1} className="flex-1 w-full mx-auto max-w-6xl px-4 pb-16 outline-none">{children}</main>
      <footer className="border-t">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-text-secondary">Your boards and your code stay in this browser. Python runs on your computer, in a place of its own that reaches nothing else.</p>
      </footer>
    </div>
  )
}
