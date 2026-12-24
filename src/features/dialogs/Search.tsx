import { useRef, useState, type KeyboardEvent } from 'react'
import { DRAWING_FUNCTIONS } from '../../core/code/drawing'
import { EXAMPLES } from '../../examples/examples'
import { LESSONS } from '../../examples/lessons'
import type { Route } from '../../store/route'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import Icon, { type IconName } from '../../ui/Icon'
import Link from '../../ui/Link'

interface Found { key: string; title: string; detail: string; to: Route; hash?: string }

/** Of each kind. */
const MOST = 6

/** Every word has to be somewhere. */
const fits = (words: readonly string[], ...texts: string[]) => {
  const all = texts.join(' ').toLowerCase()
  return words.every(word => all.includes(word))
}

/** Boards, lessons, examples and functions by name. */
export default function Search() {
  const boards = useApp(state => state.boards)
  const [text, setText] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)

  const groups: { name: string; icon: IconName; found: Found[] }[] = [
    { name: 'My boards', icon: 'boards' as const, found: boards.filter(({ name }) => fits(words, name)).map(({ id, name }) => ({ key: id, title: name, detail: '', to: { page: 'board' as const, id } })) },
    {
      name: 'Lessons', icon: 'lesson' as const,
      found: LESSONS.filter(one => fits(words, one.title, one.text, one.field)).map(({ name, title, field }) => ({ key: name, title, detail: field, to: { page: 'lesson' as const, name } })),
    },
    {
      name: 'Examples', icon: 'compass' as const,
      found: EXAMPLES.filter(one => fits(words, one.title, one.text, one.subject)).map(({ name, title, subject }) => ({ key: name, title, detail: subject, to: { page: 'example' as const, name } })),
    },
    {
      name: 'Reference', icon: 'book' as const,
      found: DRAWING_FUNCTIONS.filter(one => fits(words, one.name, one.name.replaceAll('_', ' '), one.summary)).map(({ name, summary }) => ({ key: name, title: name, detail: summary, to: { page: 'docs' as const }, hash: `#${name}` })),
    },
  ].map(group => ({ ...group, found: group.found.slice(0, MOST) })).filter(({ found }) => found.length > 0)

  const links = () => [...(list.current?.querySelectorAll('a') ?? [])]
  /** The arrow keys go through the list, and back to the field. */
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = [event.currentTarget.querySelector('input')!, ...links()]
    const at = all.indexOf(document.activeElement as HTMLAnchorElement)
    if (event.key === 'Enter' && at === 0) {
      event.preventDefault()
      links()[0]?.click()
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    all[Math.min(all.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))].focus()
  }

  return (
    <Dialog title="Search" onClose={() => openDialog(null)}>
      <div onKeyDown={onKey}>
        <div className="sticky top-0 z-1 pb-3 bg-panel">
          <input data-first role="searchbox" enterKeyHint="go" autoComplete="off" className="field min-h-12! text-base!" aria-label="Search for boards, lessons and functions" placeholder="A board, a lesson or a function" value={text} onChange={({ target }) => setText(target.value)} />
        </div>
        <div ref={list} className="space-y-5">
          {groups.map(({ name, icon, found }) => (
            <section key={name} aria-label={name}>
              <h3 className="px-3 pb-1 text-sm text-text-secondary font-medium">{name}</h3>
              <ul>
                {found.map(one => (
                  <li key={one.key}>
                    <Link to={one.to} hash={one.hash} onClick={() => openDialog(null)} className="flex items-center gap-3 min-h-11 px-3 rounded-xl hover:bg-raised focus-visible:bg-raised">
                      <Icon name={icon} className="w-4.5 h-4.5 text-text-secondary" />
                      <span className="shrink-0 max-w-[70%] truncate font-medium">{one.title}</span>
                      <span className="ml-auto min-w-0 truncate text-sm text-text-secondary">{one.detail}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p role="status" className="px-3 text-text-secondary">{groups.length === 0 ? `Nothing has “${text.trim()}” in its name.` : ''}</p>
      </div>
    </Dialog>
  )
}
