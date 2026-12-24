import { useState } from 'react'
import PageShell from '../../app/PageShell'
import { EXAMPLES } from '../../examples/examples'
import { navigate } from '../../store/route'
import { deleteBoard } from '../../store/session'
import { useApp } from '../../store/state'
import Dialog from '../../ui/Dialog'
import Icon from '../../ui/Icon'
import Link from '../../ui/Link'
import OpenFile from '../dialogs/OpenFile'
import ExampleCard from './ExampleCard'
import Hero from './Hero'
import { timeText } from './timeText'

const SHOWN_EXAMPLES = 6
const SHOWN_BOARDS = 8

const surprise = () => navigate({ page: 'example', name: EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)].name })

type Listed = ReturnType<typeof useApp.getState>['boards'][number]

function Boards() {
  const boards = useApp(state => state.boards)
  const [showsAll, setShowsAll] = useState(false)
  const [now] = useState(() => Date.now())
  const [deleting, setDeleting] = useState<Listed | null>(null)
  if (boards.length === 0) return null
  return (
    <section aria-labelledby="boards" className="mt-10">
      <h2 id="boards" className="text-2xl">Your boards</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(showsAll ? boards : boards.slice(0, SHOWN_BOARDS)).map(board => (
          <li key={board.id} className="flex items-center rounded-lg border-2 bg-panel hover:border-edge">
            <Link to={{ page: 'board', id: board.id }} className="flex-1 min-w-0 px-4 py-3 rounded-lg">
              <strong className="block truncate">{board.name}</strong>
              <span className="text-xs text-text-secondary">{timeText(board.updatedAt, now)}</span>
            </Link>
            <button className="key key-flat key-icon mr-1" onClick={() => setDeleting(board)} aria-label={`Delete ${board.name}`} title="Delete"><Icon name="trash" className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
      {boards.length > SHOWN_BOARDS && !showsAll && <button className="key mt-4" onClick={() => setShowsAll(true)}>Show all {boards.length} boards</button>}
      {deleting && (
        <Dialog
          title="Delete this board?" onClose={() => setDeleting(null)}
          actions={(
            <>
              <button className="key" onClick={() => setDeleting(null)}>Keep it</button>
              <button className="key key-danger" onClick={() => { void deleteBoard(deleting.id); setDeleting(null) }}>Delete for ever</button>
            </>
          )}
        >
          <p><b>{deleting.name}</b> goes away with all its frames and its code. This cannot be undone.</p>
        </Dialog>
      )}
    </section>
  )
}

export default function HomePage() {
  return (
    <PageShell>
      <section className="grid lg:grid-cols-[1fr_1.15fr] items-center gap-x-10 gap-y-4 pt-10 max-sm:pt-6">
        <div>
          <h1 className="text-5xl max-sm:text-4xl leading-[1.05]! [font-stretch:125%]"><span className="sunset-text">Move the maths</span> and see what it does</h1>
          <p className="mt-4 max-w-md text-lg max-sm:text-base text-text-secondary">A board without an end for functions, vectors, matrices and surfaces. Fill in a short form or write Python, then drag a slider and watch.</p>
          <div className="flex flex-wrap items-center gap-3 mt-6">
            <Link to={{ page: 'board', id: null }} className="key key-main text-base! min-h-11! px-5!"><Icon name="plus" />New board</Link>
            <button className="key text-base! min-h-11!" onClick={surprise}><Icon name="dice" />Surprise me</button>
            <OpenFile />
          </div>
        </div>
        <Hero />
      </section>
      <Boards />
      <section aria-labelledby="examples" className="mt-12">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="examples" className="text-2xl">Take one and change it</h2>
          <Link to={{ page: 'examples' }} className="link">All {EXAMPLES.length} examples</Link>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {EXAMPLES.slice(0, SHOWN_EXAMPLES).map(example => <ExampleCard key={example.name} example={example} />)}
        </div>
      </section>
    </PageShell>
  )
}
