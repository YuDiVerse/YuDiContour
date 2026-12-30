import { useCallback, useEffect, useState } from 'react'
import type { Board, Frame } from '../../../core/board/schema'
import { describeObjects, nameOfFrame } from '../../../core/code/describe'
import { changedSince, keepProposal, outerFrame, rejectProposal, useAssistant, type Proposal } from '../../../store/assistant'
import { openDialog } from '../../../store/ui'
import { useApp } from '../../../store/state'
import Icon from '../../../ui/Icon'
import { drawProposed } from '../../../store/proposalPictures'
import { useBlob } from '../../../ui/useBlob'

/** One frame of the proposal as it will be, with the ones inside it. */
function ProposedFrame({ proposal, frame }: { proposal: Proposal; frame: Frame }) {
  const picture = useBlob(useCallback(() => drawProposed(proposal, frame, 'proposed'), [proposal, frame]))
  const isNew = !proposal.base.frames.some(({ id }) => id === frame.id)
  const inside = proposal.changedIds.flatMap(id => {
    const one = proposal.board.frames.find(other => other.id === id)
    return one && outerFrame(proposal.board.frames, one).id === frame.id ? [one] : []
  })
  return (
    <li className="space-y-2">
      <p className="flex items-baseline gap-2 text-sm"><b className="truncate">{nameOfFrame(frame)}</b><span className="text-text-secondary">{isNew ? 'New' : 'Changed'}</span></p>
      <div className="aspect-3/2 rounded-xl overflow-hidden bg-board shadow-[0_0_0_1px_var(--ring)]">
        {picture.url && <img src={picture.url} alt={`${nameOfFrame(frame)}: ${describeObjects((proposal.runs[frame.id]?.facts.shows ?? []).map(title => ({ title, detail: '' })))}`} className="w-full h-full object-contain" />}
        {picture.isFailed && <p className="p-3 text-xs text-text-secondary">There is no picture. The code below is what will be on the board.</p>}
      </div>
      {inside.map(one => {
        const facts = proposal.runs[one.id]?.facts
        return (
          <div key={one.id} className="space-y-2">
            {facts?.error && <p className="message tone-error text-xs!">{inside.length > 1 && <b>{nameOfFrame(one)}: </b>}{facts.error}</p>}
            {facts?.warnings?.map(text => <p key={text} className="message tone-warning text-xs!">{text}</p>)}
            <details className="text-xs">
              <summary className="min-h-6">Code{inside.length > 1 && ` of ${nameOfFrame(one)}`}</summary>
              <pre tabIndex={0} className="mt-1 max-h-60 p-3 rounded-xl bg-raised font-mono overflow-auto">{one.code}</pre>
            </details>
          </div>
        )
      })}
    </li>
  )
}

const outerOf = ({ board, changedIds }: Proposal): Frame[] =>
  [...new Set(changedIds.flatMap(id => {
    const frame = board.frames.find(one => one.id === id)
    return frame ? [outerFrame(board.frames, frame)] : []
  }))]

function Conflicts({ proposal, board }: { proposal: Proposal; board: Board }) {
  const names = changedSince(proposal, board)
  if (names.length === 0) return null
  return <p className="message tone-warning text-xs!">You changed {names.map(name => `“${name}”`).join(' and ')} after your question. If you keep the proposal, it can take the place of your change.</p>
}

/** What the assistant wants to change. The board does not have it before the user keeps it. */
export default function ProposalCard() {
  const proposal = useAssistant(state => state.proposal)
  const board = useApp(state => state.history.board)
  const [element, setElement] = useState<HTMLElement | null>(null)
  useEffect(() => { element?.scrollIntoView?.({ block: 'nearest' }) }, [element])
  if (!proposal) return null
  return (
    <section ref={setElement} aria-label="Proposal" className="p-4 space-y-4 rounded-2xl border-2 border-primary">
      <div>
        <h3 className="text-base">Proposal</h3>
        <p className="text-xs text-text-secondary">Your board is still as it was.</p>
      </div>
      <ul className="space-y-4">{outerOf(proposal).map(frame => <ProposedFrame key={frame.id} proposal={proposal} frame={frame} />)}</ul>
      <Conflicts proposal={proposal} board={board} />
      <div className="flex flex-wrap gap-2">
        <button className="key key-main" onClick={keepProposal}>Keep</button>
        <button className="key" onClick={rejectProposal}>Discard</button>
        <button className="key key-flat" onClick={() => openDialog('compare')}><Icon name="larger" className="w-4 h-4" />Compare</button>
      </div>
    </section>
  )
}
