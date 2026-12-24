import { useEffect, useId, useState } from 'react'
import type { ShareRow, Visibility } from '../../cloud/api'
import { nameOfFrame } from '../../core/code/describe'
import { warningsOf } from '../../core/board/secrets'
import { LONGEST_ABOUT, SUBJECTS, type Subject } from '../../core/board/shareFile'
import { loadSync } from '../../store/cloud'
import { useOpenRecord } from '../../store/saveStatus'
import { markForOthers, shareOpenBoard } from '../../store/sharing'
import { useSignedIn } from '../../store/signedIn'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import { Choice } from '../../ui/fields'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'

type Wanted = 'private' | Visibility

const EXPLAINED: Record<Wanted, string> = {
  private: 'Only you can open it.',
  link: 'Everybody who has the link can look at it, move its sliders and copy it with its code. Search engines leave it out.',
  public: 'Everybody can find it in the gallery, after an administrator has looked at it. Search engines can show it too.',
}

const inHtml = (text: string) => text.replace(/[&<>"]/g, sign => `&#${sign.charCodeAt(0)};`)

/** A text to take away, with its button. */
function Copied({ label, text }: { label: string; text: string }) {
  const id = useId()
  const [said, setSaid] = useState('')
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Select the text and copy it'))
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex gap-2.5 mt-1">
        <input id={id} readOnly value={text} onFocus={({ target }) => target.select()} className="field flex-1 min-w-0 font-mono text-sm!" />
        <button className="key" onClick={() => void copy()} aria-label={`Copy: ${label}`}>Copy</button>
      </div>
      <p role="status" className="text-xs text-text-secondary">{said}</p>
    </div>
  )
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
function useMark(): string | null {
  const { history: { board }, trialId } = useApp()
  const [mark, setMark] = useState<string | null>(null)
  useEffect(() => {
    let isOver = false
    void markForOthers(board, trialId).then(next => { if (!isOver) setMark(next) })
    return () => { isOver = true }
  }, [board, trialId])
  return mark
}

function Shared({ share, isChanged }: { share: ShareRow; isChanged: boolean }) {
  const name = useApp(state => state.history.board.settings.name)
  const [now] = useState(() => Date.now())
  const { isBusy, problem, run } = useTask()
  const { board: id, link, visibility, review, sharedAt } = share
  return (
    <div className="space-y-4">
      <Copied label="Link" text={`${location.origin}/s/${link}`} />
      {visibility === 'public' && <p className="message">{review === 'approved' ? 'It is in the gallery.' : 'It waits until an administrator has looked at it. Until then only people with the link see it.'}</p>}
      <p className="text-sm text-text-secondary">Others see the board as it was {timeText(sharedAt, now)}{isChanged ? ', without your later changes.' : ', and it has not changed since then. Update it if you want another view or a newer picture.'}</p>
      <details className="[&>summary]:font-medium text-sm">
        <summary className="min-h-7">Put it into your own page, or replace the link</summary>
        <div className="mt-2 space-y-4">
          <Copied label="Code for your page" text={`<iframe src="${location.origin}/embed/${link}" title="${inHtml(name)}" width="100%" height="480" style="border:0" loading="lazy" allowfullscreen></iframe>`} />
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

/** Who can see the open board. Nothing changes before the user presses the button for it. */
export default function ShareLink() {
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const isEmpty = useApp(state => state.history.board.frames.length === 0)
  const share = useOpenRecord()?.share ?? null
  const [chosen, setChosen] = useState<Wanted | null>(null)
  const [about, setAbout] = useState<string | null>(null)
  const [subject, setSubject] = useState<Subject | null>(null)
  const [isSure, setIsSure] = useState(false)
  const { isBusy, problem, run } = useTask()
  const warnings = useWarnings()
  const mark = useMark()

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
  const hasOtherText = share !== null && (text.about.trim() !== share.about || text.subject !== share.subject)
  const isChanged = hasOtherText || (share !== null && mark !== null && mark !== share.mark)
  /** What others see is made again. A board that only gets a smaller audience stays as it is. */
  const isNewCopy = wanted !== 'private' && (present === 'private' || (present === 'link' && wanted === 'public') || wanted === present || hasOtherText)
  // The user has read them for the copy that is there
  const mustAgree = isNewCopy && warnings.length > 0 && (wanted !== present || isChanged)
  const isSame = wanted === present && !isChanged
  const action = wanted === 'private' ? 'Make it private' : present === wanted ? 'Update shared version' : wanted === 'public' ? 'Make it public' : 'Share with a link'

  const act = async () => {
    const isDone = await run(async () => {
      if (wanted === 'private') return (await loadSync()).makePrivate(share!.board)
      if (isNewCopy) return shareOpenBoard({ visibility: wanted, about: text.about.trim(), subject: text.subject })
      return (await loadSync()).shareWith(share!.board, wanted)
    })
    if (!isDone) return
    setChosen(null)
    setAbout(null)
    setSubject(null)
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
        {wanted !== 'private' && (
          <>
            <label className="block text-sm font-medium">
              What it shows, in a sentence or two
              <textarea className="field mt-1 font-normal" rows={2} maxLength={LONGEST_ABOUT} value={text.about} onChange={({ target }) => setAbout(target.value.replace(/\n/g, ' '))} />
            </label>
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
        {!(isSame && present === 'private') && <button className={`key ${wanted === 'private' ? 'key-danger' : isSame ? '' : 'key-main'}`} disabled={isBusy || (mustAgree && !isSure)} onClick={() => void act()}>{isBusy ? 'One moment…' : action}</button>}
      </div>
    </section>
  )
}
