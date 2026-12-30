import { useEffect, type ReactNode } from 'react'
import { usePreferences } from '../store/preferences'
import { useRoute, type Route } from '../store/route'
import { openDialog, useUi } from '../store/ui'
import { useSignedIn } from '../store/signedIn'
import Icon, { type IconName } from '../ui/Icon'
import Link from '../ui/Link'
import Logo from '../ui/Logo'
import ThemeButton from '../ui/ThemeButton'

const PAGES: readonly { to: Route; name: string; icon: IconName }[] = [
  { to: { page: 'home' }, name: 'Explore', icon: 'compass' },
  { to: { page: 'gallery' }, name: 'Gallery', icon: 'globe' },
  { to: { page: 'boards' }, name: 'My boards', icon: 'boards' },
  { to: { page: 'docs' }, name: 'Reference', icon: 'book' },
]

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input:not([type="range"]), textarea, select')

/** The key / opens the search, as on many pages. */
function useSearchKey() {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
      if (useUi.getState().dialog || !usePreferences.getState().usesSingleKeys) return
      event.preventDefault()
      openDialog('search')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/** The top and the end of every page that is not a board. On a phone and an upright tablet the pages are at the lower edge, near the thumbs. */
export default function PageShell({ children, isWide }: { children: ReactNode; /** The page sets the width of its parts itself. */ isWide?: boolean }) {
  const page = useRoute(state => (['lessons', 'examples'].includes(state.route.page) ? 'home' : state.route.page))
  useSearchKey()
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const accountText = isSignedIn ? 'Account' : 'Sign in'
  const newBoard: Route = { page: 'board', id: null }
  return (
    <div className="shell glow">
      <a href="#content" className="key key-main absolute left-3 -top-20 focus:top-3 z-30">Go to the content</a>
      <header className="shell-top">
        <Link to={{ page: 'home' }} className="justify-self-start flex items-center gap-2.5 min-h-11 pr-2 font-display text-xl font-semibold tracking-tight"><Logo />Contour</Link>
        <nav aria-label="Pages" className="shell-pages">
          {PAGES.map(({ to, name }) => <Link key={name} to={to} aria-current={page === to.page ? 'page' : undefined} className="key key-flat">{name}</Link>)}
        </nav>
        <div className="justify-self-end flex items-center gap-1">
          <button className="key key-flat key-icon" onClick={() => openDialog('search')} aria-label="Search" title="Search (/)"><Icon name="search" /></button>
          <span className="shell-wide"><ThemeButton /></span>
          <Link to={{ page: 'account' }} aria-current={page === 'account' ? 'page' : undefined} className="key key-flat key-icon" aria-label={accountText} title={accountText}><Icon name="user" /></Link>
          <button className="key key-flat key-icon" onClick={() => openDialog('settings')} aria-label="Settings" title="Settings"><Icon name="settings" /></button>
          <Link to={newBoard} className="shell-wide key key-solid ml-1.5"><Icon name="plus" className="w-4.5 h-4.5" /><span className="max-[900px]:sr-only">New board</span></Link>
        </div>
      </header>
      <main id="content" tabIndex={-1} className={`flex-1 w-full outline-none ${isWide ? '' : 'page-width'}`}>{children}</main>
      <footer className="page-width pt-16 pb-8 text-sm text-text-secondary">
        <p>{isSignedIn ? 'Your boards are in this browser and in your account. Nobody else sees them, except those that you share and the apps that you connect.' : 'Your boards and your code stay in this browser.'} Python runs on your computer, in a place of its own that reaches nothing else.</p>
        <nav aria-label="More" className="mt-4 flex flex-wrap gap-x-6">
          <Link to={{ page: 'help' }} className="link py-1.5">Help</Link>
          <Link to={{ page: 'terms' }} className="link py-1.5">Terms of use</Link>
          <Link to={{ page: 'privacy' }} className="link py-1.5">Privacy</Link>
          <a href={`${import.meta.env.BASE_URL}licences.txt`} className="link py-1.5">Licences</a>
          <span className="py-1.5">For people who are 18 or older.</span>
        </nav>
      </footer>
      <nav aria-label="Pages" className="shell-tabs">
        {PAGES.map(({ to, name, icon }) => <Link key={name} to={to} aria-current={page === to.page ? 'page' : undefined} className="shell-tab"><Icon name={icon} />{name}</Link>)}
        <Link to={newBoard} aria-label="New board" className="shell-new"><Icon name="plus" className="w-6 h-6" /></Link>
      </nav>
    </div>
  )
}
