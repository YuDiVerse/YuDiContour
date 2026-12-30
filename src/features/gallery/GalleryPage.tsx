import { useEffect, useState } from 'react'
import PageShell from '../../app/PageShell'
import { listGallery, shownPicture, type GalleryRow } from '../../cloud/api'
import { SUBJECTS, type Subject } from '../../core/board/shareFile'
import { themeName, usePreferences } from '../../store/preferences'
import { useTask } from '../../ui/useTask'

/** After the last key. Every search is a request, and it reads all boards of the gallery. */
const PAUSE_MS = 400

interface Found { subject: Subject | null; words: string; boards: GalleryRow[]; next: string | null }

/** A board of somebody else. Its page is no part of the app, so this is a plain link. */
function Tile({ board: { link, title, about, subject } }: { board: GalleryRow }) {
  const theme = usePreferences(() => themeName())
  return (
    <li>
      <a href={`/s/${link}`} className="tile group flex flex-col h-full">
        <span className="shrink-0 overflow-hidden bg-board"><img src={shownPicture(link, theme)} alt="" width={640} height={400} loading="lazy" decoding="async" className="tile-picture w-full aspect-8/5 object-cover" /></span>
        <span className="flex-1 flex flex-col px-5 pt-4 pb-5">
          <span className="flex items-baseline justify-between gap-3">
            <strong className="min-w-0 text-lg leading-tight font-semibold wrap-anywhere line-clamp-2">{title}</strong>
            <span className="shrink-0 text-xs text-text-secondary">{subject}</span>
          </span>
          {about && <span className="mt-1.5 text-sm text-text-secondary wrap-anywhere line-clamp-3">{about}</span>}
        </span>
      </a>
    </li>
  )
}

/** The public boards of everybody. An administrator has looked at each of them. */
export default function GalleryPage() {
  const [text, setText] = useState('')
  const [words, setWords] = useState('')
  const [subject, setSubject] = useState<Subject | null>(null)
  const [found, setFound] = useState<Found | null>(null)
  const [failed, setFailed] = useState<{ subject: Subject | null; words: string; text: string } | null>(null)
  const [tries, setTries] = useState(0)
  const { isBusy, problem, run } = useTask()

  useEffect(() => {
    const timer = setTimeout(() => setWords(text.trim()), PAUSE_MS)
    return () => clearTimeout(timer)
  }, [text])
  useEffect(() => {
    // An answer can come after that of a later question
    let isOver = false
    listGallery(subject, words, null).then(
      page => {
        if (isOver) return
        setFailed(null)
        setFound({ subject, words, ...page })
      },
      (error: unknown) => { if (!isOver) setFailed({ subject, words, text: error instanceof Error ? error.message : 'Something went wrong. Try again.' }) },
    )
    return () => { isOver = true }
  }, [subject, words, tries])

  const isHere = (one: { subject: Subject | null; words: string } | null) => one?.subject === subject && one.words === words
  const more = () => run(async () => {
    const page = await listGallery(subject, words, found!.next)
    // Somebody can have chosen another subject meanwhile
    setFound(now => (now === found ? { ...found!, boards: [...found!.boards, ...page.boards], next: page.next } : now))
  })
  const again = () => {
    setFailed(null)
    setTries(count => count + 1)
  }
  const chip = (value: Subject | null, name: string) => <button key={name} className="key" aria-pressed={subject === value} onClick={() => setSubject(value)}>{name}</button>
  const hasFailed = isHere(failed)

  return (
    <PageShell>
      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 pb-3">
        <h1 className="text-5xl max-sm:text-4xl">Gallery</h1>
        <input type="search" maxLength={100} className="field w-64! max-sm:w-full!" aria-label="Search by title" placeholder="Search by title" value={text} onChange={({ target }) => setText(target.value)} />
      </div>
      <p className="mb-6 max-w-xl text-text-secondary">Boards that others made and shared with everybody. Move them, look at their code, and copy one to go on with it. To add yours, open it and press Share.</p>
      <div role="group" aria-label="Subjects" className="chips mb-6">{chip(null, 'All subjects')}{SUBJECTS.map(name => chip(name, name))}</div>
      {hasFailed && (
        <div role="alert" className="message tone-error flex flex-wrap items-center gap-3"><p className="flex-1 min-w-48">{failed!.text}</p><button className="key" onClick={again}>Try again</button></div>
      )}
      {!hasFailed && !found && <p role="status" className="py-10 text-center text-text-secondary">Loading…</p>}
      {!hasFailed && found && (
        <div aria-busy={!isHere(found)}>
          <p role="status" className={found.boards.length > 0 ? 'sr-only' : 'py-10 text-center text-text-secondary'}>
            {found.boards.length > 0 ? `${found.boards.length}${found.next === null ? '' : ' or more'} boards` : found.words || found.subject ? 'No board fits. Try another word or another subject.' : 'There is no board here yet. Yours can be the first one.'}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{found.boards.map(board => <Tile key={board.link} board={board} />)}</ul>
          {problem && <p role="alert" className="message tone-error mt-6">{problem}</p>}
          {found.next !== null && isHere(found) && <p className="mt-8 text-center"><button className="key" disabled={isBusy} onClick={() => void more()}>{isBusy ? 'One moment…' : 'Show more'}</button></p>}
        </div>
      )}
    </PageShell>
  )
}
