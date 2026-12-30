import { useCallback, useEffect } from 'react'
import type { Frame } from '../../core/board/schema'
import { nameOfFrame } from '../../core/code/describe'
import { keepProposal, outerFrame, rejectProposal, useAssistant, type Proposal } from '../../store/assistant'
import { drawProposed } from '../../store/proposalPictures'
import { useApp } from '../../store/state'
import { openDialog } from '../../store/ui'
import Dialog from '../../ui/Dialog'
import { useBlob } from '../../ui/useBlob'

const close = () => openDialog(null)

function Picture({ proposal, frame, which }: { proposal: Proposal; frame: Frame; which: 'now' | 'proposed' }) {
  const { url, isFailed } = useBlob(useCallback(() => drawProposed(proposal, frame, which), [proposal, frame, which]))
  const title = which === 'now' ? 'Now' : 'Proposal'
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-sm text-text-secondary">{title}</figcaption>
      <div className="aspect-3/2 rounded-xl overflow-hidden bg-board shadow-[0_0_0_1px_var(--ring)]">
        {url && <img src={url} alt={`${nameOfFrame(frame)}, ${which === 'now' ? 'as it is now' : 'as it would be'}`} className="w-full h-full object-contain" />}
        {isFailed && <p className="p-3 text-xs text-text-secondary">There is no picture.</p>}
      </div>
    </figure>
  )
}

/** The board and the proposal of the assistant beside each other. */
export default function Compare() {
  const proposal = useAssistant(state => state.proposal)
  const now = useApp(state => state.history.board.frames)
  // Another board was opened
  useEffect(() => { if (!proposal) close() }, [proposal])
  if (!proposal) return null
  const { frames } = proposal.board
  const outer = [...new Set(proposal.changedIds.map(id => outerFrame(frames, frames.find(one => one.id === id)!)))]
  return (
    <Dialog
      title="Compare" onClose={close}
      actions={<><button className="key" onClick={() => { rejectProposal(); close() }}>Discard</button><button className="key key-main" data-first onClick={() => { keepProposal(); close() }}>Keep</button></>}
    >
      <div className="wide space-y-6">
        {outer.map(frame => {
          const old = now.find(({ id }) => id === frame.id)
          return (
            <section key={frame.id} aria-label={nameOfFrame(frame)}>
              <h3 className="mb-2 text-base">{nameOfFrame(frame)}</h3>
              {!old && <p className="mb-2 text-sm">This frame is new.</p>}
              <div className={old ? 'grid gap-4 sm:grid-cols-2' : 'max-w-3xl mx-auto'}>
                {old && <Picture proposal={proposal} frame={old} which="now" />}
                <Picture proposal={proposal} frame={frame} which="proposed" />
              </div>
            </section>
          )
        })}
      </div>
    </Dialog>
  )
}
