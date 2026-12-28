import { drawnOf } from '../../../core/board/scene'
import { goToLine } from '../../../store/actions'
import { findFrame, useApp, type Run } from '../../../store/state'
import { wish, WISHES } from '../../../store/wishes'
import Icon from '../../../ui/Icon'

const TEXT = 'max-h-40 overflow-y-auto p-3 rounded-xl bg-raised text-text-primary text-xs font-mono whitespace-pre-wrap break-words'

export const countText = (count: number) => (count === 1 ? '1 object' : `${count} objects`)

/** What the last run of a frame did, when there is more to say than that it worked, and what its code printed. */
export default function Results({ run, id }: { run: Run; id: string }) {
  const count = useApp(state => drawnOf(state.scenes[id] ?? []).length)
  const frame = useApp(state => findFrame(state, id))
  const oldPicture = count > 0 && <p className="mt-1">The picture is still from the last run that worked.</p>
  if (run.status === 'working') return <p className="message">{run.text ?? 'Running the code…'}</p>
  if (run.status === 'stopped') return <p className="message tone-warning text-text-primary">{run.message}</p>
  return (
    <>
      {run.status === 'failed' ? (
        <div className="message tone-error text-text-primary" data-testid="run-error">
          {run.error.line === null
            ? <b>The code has a mistake</b>
            : <b>There is a mistake in <button className="link" onClick={() => goToLine(id, run.error.line!)}>line {run.error.line}</button></b>}
          <p className="mt-1 font-mono text-xs whitespace-pre-wrap break-words max-h-32 overflow-y-auto">{run.error.message}</p>
          {oldPicture}
          {frame && <button className="key mt-2" onClick={() => wish('fix', frame)}><Icon name="spark" className="w-4 h-4" />{WISHES.fix.label}</button>}
          {run.error.details && (
            <details className="mt-1 text-xs">
              <summary className="min-h-6">Everything that Python said</summary>
              <pre className={TEXT}>{run.error.details}</pre>
            </details>
          )}
        </div>
      ) : run.warnings.length > 0 ? (
        <ul className="message tone-warning text-text-primary space-y-1">{run.warnings.map(text => <li key={text}>{text}</li>)}</ul>
      ) : null}
      {run.output && (
        <section aria-label="Printed text">
          <h3 className="mb-1 text-xs">Printed text</h3>
          <pre className={TEXT}>{run.output}</pre>
        </section>
      )}
    </>
  )
}
