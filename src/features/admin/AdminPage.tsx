import { useEffect, useState, type ReactNode } from 'react'
import PageShell from '../../app/PageShell'
import { blockAccount, dropReports, reviewBoard, shownPicture, turnPublicOff, type ReviewRow, type ToReview } from '../../cloud/api'
import { REASONS, type Reason } from '../../core/board/shareFile'
import { decide, openAdmin, useAdmin } from '../../store/admin'
import Link from '../../ui/Link'
import { useTask } from '../../ui/useTask'
import { timeText } from '../home/timeText'
import StatusPart from './StatusPart'
import StoragePart from './StoragePart'

type Act = (work: (token: string) => Promise<unknown>) => void

const stateOf = ({ review, visibility }: ReviewRow) => {
  if (review === 'hidden') return 'Hidden'
  if (visibility === 'link') return 'Shared with a link'
  return review === 'approved' ? 'In the gallery' : 'Waits for the gallery'
}

/** Whoever shares a board can send any three pictures, so all of them have to be seen: in the gallery for each theme, and in messengers. */
const PICTURES = { light: 'In the light theme', dark: 'In the dark theme', card: 'In messengers' } as const

function Row({ row, now, isBusy, act }: { row: ReviewRow; now: number; isBusy: boolean; act: Act }) {
  const { link, title, about, subject, visibility, review, files, sharedAt, owner, ownerName, reports } = row
  const button = (text: string, work: Parameters<Act>[0], look = '') => <button className={`key ${look}`} disabled={isBusy} aria-label={`${text}: ${title}`} onClick={() => act(work)}>{text}</button>
  // Nobody can open a hidden board, so its picture is not there either
  const isOpen = review !== 'hidden'
  return (
    <li className="tile p-5 flex flex-wrap gap-5">
      {isOpen && (
        <div className="w-full flex flex-wrap gap-4">
          {Object.entries(PICTURES).map(([part, where]) => (
            <figure key={part} className="w-60 max-sm:w-full">
              <img src={shownPicture(link, part as keyof typeof PICTURES)} alt={`${where}: ${title}`} width={240} height={150} loading="lazy" className="w-full aspect-8/5 rounded-xl object-contain bg-board" />
              <figcaption className="mt-1 text-xs text-text-secondary">{where}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="flex-1 min-w-60">
        <h3 className="text-lg wrap-anywhere">{title}</h3>
        <p className="text-sm text-text-secondary wrap-anywhere">{stateOf(row)} · {subject} · {timeText(sharedAt, now)} · by {ownerName}</p>
        {about && <p className="mt-2 wrap-anywhere">{about}</p>}
        {reports.length > 0 && (
          <ul aria-label="Reports" className="message tone-warning mt-3 space-y-1.5">
            {reports.map(({ reason, text, reportedAt }, index) => <li key={index} className="wrap-anywhere"><b className="font-medium">{REASONS[reason as Reason]}</b>, {timeText(reportedAt, now)}{text && <>: {text}</>}</li>)}
          </ul>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5">
          {isOpen && <a href={`/s/${link}`} target="_blank" rel="noopener" className="key" aria-label={`Look at it: ${title}`}>Look at it</a>}
          {visibility === 'public' && review === 'waiting' && button('Approve', token => reviewBoard(token, link, 'approved', files), 'key-main')}
          {review === 'hidden' ? button('Show it again', token => reviewBoard(token, link, 'waiting', files)) : button('Hide', token => reviewBoard(token, link, 'hidden', files), 'key-danger')}
          {reports.length > 0 && button('Remove the reports', token => dropReports(token, link))}
          {button('Block the account', token => blockAccount(token, owner, true), 'key-danger')}
        </div>
      </div>
    </li>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-10"><h2 className="mb-4 text-2xl">{title}</h2>{children}</section>

function Review({ review: { isPublicOff, boards, blocked } }: { review: ToReview }) {
  const [now] = useState(() => Date.now())
  const { isBusy, problem, run } = useTask()
  const act: Act = work => void run(() => decide(work))
  return (
    <>
      {problem && <p role="alert" className="message tone-error">{problem}</p>}
      {isPublicOff && <p role="status" className="message tone-warning">All shared boards are turned off. Nobody can open one, and the gallery is empty.</p>}
      <Part title="Boards to look at">
        {boards.length === 0 ? <p className="text-text-secondary">Nothing waits for you.</p>
          : <ul className="space-y-4">{boards.map(row => <Row key={row.link} row={row} now={now} isBusy={isBusy} act={act} />)}</ul>}
        {boards.length >= 50 && <p className="mt-4 text-text-secondary">There are more. They come when you have decided about some of these.</p>}
      </Part>
      <Part title="Storage"><StoragePart blocked={new Set(blocked.map(({ id }) => id))} act={{ isBusy, run: act }} /></Part>
      <Part title="Today"><StatusPart /></Part>
      <Part title="Blocked accounts">
        <p className="mb-4 max-w-xl text-text-secondary">Somebody who is blocked can look at the own boards and delete the account, and nothing else. Nobody can open what they shared.</p>
        <ul className="space-y-2.5">
          {blocked.map(({ id, name, blockedAt }) => (
            <li key={id} className="flex flex-wrap items-center gap-3">
              <span className="wrap-anywhere">{name} <span className="text-sm text-text-secondary">{timeText(blockedAt, now)}</span></span>
              <button className="key" disabled={isBusy} aria-label={`Unblock: ${name}`} onClick={() => act(token => blockAccount(token, id, false))}>Unblock</button>
            </li>
          ))}
        </ul>
      </Part>
      <Part title="Everything at once">
        <p className="mb-4 max-w-xl text-text-secondary">Turns off all shared boards, their pages, the embedded ones and the gallery, within a minute. They come back as they were.</p>
        <button className={`key ${isPublicOff ? '' : 'key-danger'}`} disabled={isBusy} onClick={() => act(token => turnPublicOff(token, !isPublicOff))}>{isPublicOff ? 'Turn all shared boards on again' : 'Turn off all shared boards'}</button>
      </Part>
    </>
  )
}

export default function AdminPage() {
  const step = useAdmin(state => state.step)
  useEffect(() => { void openAdmin() }, [])
  return (
    <PageShell>
      <h1 className="pt-4 pb-3 text-5xl max-sm:text-4xl">Administration</h1>
      {step.name === 'loading' && <p role="status" className="text-text-secondary">Loading…</p>}
      {step.name === 'nothing' && <p>There is nothing here for you. If you are an administrator, <Link to={{ page: 'account' }} className="link">sign in</Link> first.</p>}
      {step.name === 'failed' && <div role="alert" className="message tone-error flex flex-wrap items-center gap-3"><p className="flex-1 min-w-48">{step.text}</p><button className="key" onClick={() => void openAdmin()}>Try again</button></div>}
      {step.name === 'ready' && <Review review={step.review} />}
    </PageShell>
  )
}
