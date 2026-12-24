import { useState } from 'react'
import { reportBoard } from '../../cloud/api'
import { LONGEST_REPORT, REASONS, type Reason } from '../../core/board/shareFile'
import { sharedLink } from '../../store/viewer'
import Dialog from '../../ui/Dialog'
import { useTask } from '../../ui/useTask'

/** Tells us about a board that should not be there. */
export default function Report({ onClose }: { onClose: () => void }) {
  const [reason, setReason] = useState<Reason | null>(null)
  const [text, setText] = useState('')
  const [isSent, setIsSent] = useState(false)
  const { isBusy, problem, run } = useTask()
  if (isSent) return <Dialog title="Thank you" onClose={onClose}><p role="status">We will look at this board.</p></Dialog>
  return (
    <Dialog title="Report this board" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={async event => {
          event.preventDefault()
          if (reason && await run(() => reportBoard(sharedLink, reason, text.trim()))) setIsSent(true)
        }}
      >
        <fieldset>
          <legend className="mb-1 font-medium">What is wrong with it?</legend>
          {Object.entries(REASONS).map(([value, name]) => (
            <label key={value} className="flex items-center gap-3 min-h-10 cursor-pointer">
              <input type="radio" name="reason" required checked={reason === value} onChange={() => setReason(value as Reason)} className="w-5 h-5" />{name}
            </label>
          ))}
        </fieldset>
        <label className="block text-sm font-medium">
          More about it, if you like
          <textarea className="field mt-1 font-normal" rows={3} maxLength={LONGEST_REPORT} value={text} onChange={({ target }) => setText(target.value)} />
        </label>
        <p className="text-sm text-text-secondary">We do not ask who you are.</p>
        {problem && <p role="alert" className="message tone-error">{problem}</p>}
        <button className="key key-main" disabled={isBusy}>Send the report</button>
      </form>
    </Dialog>
  )
}
