import { useEffect, useState } from 'react'
import { shownPicture, type ShareRow, type Visibility } from '../../cloud/api'
import { nameOfFrame } from '../../core/code/describe'
import { LIMITS } from '../../core/board/limits'
import { warningsOf } from '../../core/board/secrets'
import { CARD_SIZE, EMBED_SIZE, embedCode, LONGEST_ABOUT, NO_ABOUT, SUBJECTS, type Subject } from '../../core/board/shareFile'
import { useBoardList, type ListedBoard } from '../../store/boardList'
import { loadSync } from '../../store/cloud'
import { useOpenRecord } from '../../store/saveStatus'
import { markForOthers, shareOpenBoard } from '../../store/sharing'
import { useSignedIn } from '../../store/signedIn'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import Copied from '../../ui/Copied'
import { Checkbox, Choice } from '../../ui/fields'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'

type Wanted = 'private' | Visibility

const EXPLAINED: Record<Wanted, string> = {
  private: 'Only you can open it.',
  link: 'Everybody who has the link can look at it, move its sliders and copy it with its code. Search engines leave it out.',
  public: 'Everybody can find it in the gallery, after an administrator has looked at it. Search engines can show it too.',
}

/** What the user should know before others see the board. */
function useWarnings(): string[] {
  const board = useApp(state => state.history.board)
  const { foreignIds, scenes, drawnBy } = useApp()
  const names = (isMeant: (frame: typeof board.frames[number]) => boolean) => board.frames.filter(isMeant).map(frame => `“${nameOfFrame(frame)}”`)
  const foreign = names(({ id }) => foreignIds.has(id))
  const old = names(({ id, code }) => code.trim() !== '' && !foreignIds.has(id) && (!scenes[id] || drawnBy[id] !== code))
  return [
    ...warningsOf(board),
    ...board.source ? ['This is a copy of a board that somebody else shared. Ask before you share the work of others.'] : [],
    ...foreign.length > 0 ? [`The code of ${foreign.join(', ')} is not yours and has not run here, so others see no picture of it.`] : [],
    ...old.length > 0 ? [`The code of ${old.join(', ')} has not run since you changed it, so others see an older picture or none.`] : [],
  ]
}

/** The mark of what others would get now, or null while nobody has calculated it. */
function useMark(hasData: boolean): string | null {
  const { history: { board }, trialId } = useApp()
  const [mark, setMark] = useState<string | null>(null)
  useEffect(() => {
    let isOver = false
    void markForOthers(board, trialId, hasData).then(next => { if (!isOver) setMark(next) })
    return () => { isOver = true }
  }, [board, trialId, hasData])
  return mark
}

/** As a messenger shows the link. The picture is the one that it gets. */
function LinkCard({ share: { link, title, about, sharedAt } }: { share: ShareRow }) {
  return (
    <figure>
      <figcaption className="mb-1 text-sm font-medium">In a messenger it looks like this</figcaption>
      <div className="flex max-w-md rounded-xl overflow-hidden border border-(--ring) bg-board">
        {/* The address stays the same after an update, so the browser would keep the old picture */}
        <img src={`${shownPicture(link, 'card')}?${sharedAt}`} alt="The picture of the board" {...CARD_SIZE} className="w-44 max-sm:w-32 h-auto self-center aspect-1200/630 object-cover" />
        <div className="flex-1 min-w-0 px-3 py-2 self-center text-sm">
          <p className="truncate font-medium">{title}</p>
          <p className="line-clamp-2 text-text-secondary">{about || NO_ABOUT}</p>
          <p className="truncate text-xs text-text-secondary">{location.host}</p>
        </div>
      </div>
    </figure>
  )
}

function Shared({ share, isChanged }: { share: ShareRow; isChanged: boolean }) {
  const [now] = useState(() => Date.now())
  const { isBusy, problem, run } = useTask()
  const { board: id, link, title, visibility, review, sharedAt } = share
  return (
    <div className="space-y-4">
      <Copied label="Link" text={`${location.origin}/s/${link}`} />
      <LinkCard share={share} />
      {visibility === 'public' && <p className="message">{review === 'approved' ? 'It is in the gallery.' : 'It waits until an administrator has looked at it. Until then only people with the link see it.'}</p>}
      <p className="text-sm text-text-secondary">Others see the board as it was {timeText(sharedAt, now)}{isChanged ? ', without your later changes.' : ', and it has not changed since then. Update it if you want another view or a newer picture.'}</p>
      <div>
        <Copied label="Code for your own page" text={embedCode(location.origin, link, title, { width: '100%', height: EMBED_SIZE.height })} />
        <p className="text-sm text-text-secondary">It shows the board itself, which readers can move. In WordPress and in other places that know oEmbed the link alone does the same.</p>
      </div>
      <details className="[&>summary]:font-medium text-sm">
        <summary className="min-h-7">Replace the link</summary>
        <div className="mt-2 space-y-4">
          <p className="flex flex-wrap items-center gap-3">
            <button className="key" disabled={isBusy} onClick={() => void run(async () => (await loadSync()).renewLink(id))}>Make a new link</button>
            <span className="flex-1 min-w-48 text-text-secondary">The present link, and every page that shows the board with it, stops working within a minute.</span>
          </p>
          {problem && <p role="alert" className="message tone-error">{problem}</p>}
        </div>
      </details>
    </div>
  )
}

/** How many boards the account shares already, before the user has written anything for one more. */
function SharedAlready({ boards }: { boards: readonly ListedBoard[] }) {
  const { isBusy, problem, run } = useTask()
  const isFull = boards.length >= LIMITS.sharedBoards
  return (
    <div className={isFull ? 'message tone-warning' : ''}>
      <p role="status" className="text-sm">An account can share {LIMITS.sharedBoards} boards at a time, and you share {boards.length || 'none'} now.{isFull && ' Make one of them private to share this one. Its link stops working within a minute.'}</p>
      {isFull && (
        <ul aria-label="Boards that you share" className="mt-2 space-y-1.5">
          {boards.map(({ id, name, deletedAt, share }) => (
            <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="flex-1 min-w-40 truncate">{name}{deletedAt !== null && ' (in the trash)'}</span>
              {share?.review === 'hidden'
                ? <span className="text-sm">Hidden by an administrator</span>
                : <button className="key" disabled={isBusy} aria-label={`Make it private: ${name}`} onClick={() => void run(async () => (await loadSync()).makePrivate(id))}>Make it private</button>}
            </li>
          ))}
        </ul>
      )}
      {problem && <p role="alert" className="mt-2 text-error">{problem}</p>}
    </div>
  )
}

/** Who can see the open board. Nothing changes before the user presses the button for it. */
export default function ShareLink() {
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const isEmpty = useApp(state => state.history.board.frames.length === 0)
  const share = useOpenRecord()?.share ?? null
  const { boards, trash } = useBoardList()
  const [chosen, setChosen] = useState<Wanted | null>(null)
  const [about, setAbout] = useState<string | null>(null)
  const [subject, setSubject] = useState<Subject | null>(null)
  const [isSure, setIsSure] = useState(false)
  const tables = useApp(state => state.history.board.data)
  const [withData, setWithData] = useState<boolean | null>(null)
  // Only when the user says so, and then the next update has it too
  const hasData = tables !== undefined && (withData ?? share?.hasData === 1)
  const { isBusy, problem, run } = useTask()
  const warnings = useWarnings()
  const mark = useMark(hasData)

  const title = <h3 className="mb-2 text-base">As a link</h3>
  if (!isSignedIn) return (
    <section>
      {title}
      <p className="mb-3 text-sm text-text-secondary">With an account you can share a board with a link. Others see it at once, and can move it and its sliders, also without an account.</p>
      <Link to={{ page: 'account' }} className="key" onClick={() => openDialog(null)}>Sign in</Link>
    </section>
  )
  if (isEmpty && !share) return <section>{title}<p className="text-sm text-text-secondary">The board is empty. As soon as it has a frame, you can share it.</p></section>
  if (share?.review === 'hidden') return <section>{title}<p role="alert" className="message tone-error">An administrator has hidden this board. Nobody else can see it, and it cannot be shared again.</p></section>

  const present: Wanted = share?.visibility ?? 'private'
  const wanted = chosen ?? present
  const text = { about: about ?? share?.about ?? '', subject: subject ?? (share?.subject as Subject | undefined) ?? 'Other' }
  const hasOtherText = share !== null && (text.about.trim() !== share.about || text.subject !== share.subject || hasData !== (share.hasData === 1))
  const isChanged = hasOtherText || (share !== null && mark !== null && mark !== share.mark)
  /** What others see is made again. A board that only gets a smaller audience stays as it is. */
  const isNewCopy = wanted !== 'private' && (present === 'private' || (present === 'link' && wanted === 'public') || wanted === present || hasOtherText)
  // The user has read them for the copy that is there
  const mustAgree = isNewCopy && warnings.length > 0 && (wanted !== present || isChanged)
  const isSame = wanted === present && !isChanged
  const action = wanted === 'private' ? 'Make it private' : present === wanted ? 'Update shared version' : wanted === 'public' ? 'Make it public' : 'Share with a link'

  // One that is shared already can always get an update
  const others = share ? [] : [...boards, ...trash].filter(one => one.share !== null)
  const hasNoRoom = wanted !== 'private' && others.length >= LIMITS.sharedBoards

  const act = async () => {
    const isDone = await run(async () => {
      if (wanted === 'private') return (await loadSync()).makePrivate(share!.board)
      if (isNewCopy) return shareOpenBoard({ visibility: wanted, about: text.about.trim(), subject: text.subject, hasData })
      return (await loadSync()).shareWith(share!.board, wanted)
    })
    if (!isDone) return
    setChosen(null)
    setAbout(null)
    setSubject(null)
    setWithData(null)
    setIsSure(false)
  }

  return (
    <section>
      {title}
      <Choice label="Who can open this board" isLabelHidden value={wanted} onChange={setChosen} options={[{ value: 'private', text: 'Only me' }, { value: 'link', text: 'With the link' }, { value: 'public', text: 'Everybody' }]} />
      <p className="mt-2 mb-4 text-sm text-text-secondary">{EXPLAINED[wanted]}</p>
      <div className="space-y-4">
        {share && wanted === present && <Shared share={share} isChanged={isChanged} />}
        {share && wanted === 'private' && <p className="text-sm">The link, and every page that shows the board with it, stops working within a minute.</p>}
        {wanted !== 'private' && !share && <SharedAlready boards={others} />}
        {wanted !== 'private' && (
          <>
            <label className="block text-sm font-medium">
              What it shows, in a sentence or two
              <textarea className="field mt-1 font-normal" rows={2} maxLength={LONGEST_ABOUT} value={text.about} onChange={({ target }) => setAbout(target.value.replace(/\n/g, ' '))} />
            </label>
            {tables && (
              <Checkbox
                label="Share the data too" isOn={hasData} onChange={setWithData}
                help={`${tables.map(({ name, rows }) => `“${name}” with ${rows.toLocaleString('en')} rows`).join(', ')}. ${wanted === 'public' ? 'Everybody' : 'Everybody with the link'} can then copy all of it. Without it others see what your frames show, but code that uses the data does not run for them.`}
              />
            )}
            {wanted === 'public' && (
              <label className="block text-sm font-medium">
                Subject
                <select className="field mt-1 font-normal" value={text.subject} onChange={({ target }) => setSubject(target.value as Subject)}>{SUBJECTS.map(one => <option key={one}>{one}</option>)}</select>
              </label>
            )}
          </>
        )}
        {mustAgree && (
          <div className="message tone-warning space-y-2">
            <ul className="space-y-1.5">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
            <label className="flex items-center gap-2.5 min-h-7 font-medium cursor-pointer"><input type="checkbox" className="w-5 h-5 shrink-0" checked={isSure} onChange={({ target }) => setIsSure(target.checked)} />Share it all the same</label>
          </div>
        )}
        {problem && <p role="alert" className="message tone-error">{problem}</p>}
        {!(isSame && present === 'private') && <button className={`key ${wanted === 'private' ? 'key-danger' : isSame ? '' : 'key-main'}`} disabled={isBusy || hasNoRoom || (mustAgree && !isSure)} onClick={() => void act()}>{isBusy ? 'One moment…' : action}</button>}
      </div>
    </section>
  )
}
