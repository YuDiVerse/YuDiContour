import { Suspense, useState } from 'react'
import type { CallAtCursor } from '../../../core/code/cursor'
import { nameOfFrame } from '../../../core/code/describe'
import { DRAWING_FUNCTIONS } from '../../../core/code/drawing'
import { isOptional } from '../../../core/code/reference'
import { dispatch, redoChange, runByUser, select, undoChange } from '../../../store/actions'
import { mayChange, openDialog, showPicture, useUi } from '../../../store/ui'
import { usePreferences } from '../../../store/preferences'
import { stopRun } from '../../../store/runner'
import { useApp } from '../../../store/state'
import Icon from '../../../ui/Icon'
import { lazyPart } from '../../../ui/lazyPart'
import Link from '../../../ui/Link'
import { frameInHand } from '../running'
import { usePython } from '../usePython'
import Results, { countText } from './Results'
import type { EditorProps } from './Editor'

const Editor = lazyPart<EditorProps>('code editor', () => import('./Editor'))

/** What the function at the cursor does, and the argument that the user writes now. */
function Help({ call }: { call: CallAtCursor | null }) {
  const one = call && DRAWING_FUNCTIONS.find(({ name }) => name === call.name)
  if (!one) {
    return <p>Type a name such as <code>plot</code> to see what it needs, or <Link to={{ page: 'docs' }} className="link">read about all functions</Link>.</p>
  }
  const active = typeof call.argument === 'number' ? one.arguments[call.argument] : one.arguments.find(({ name }) => name === call.argument)
  return (
    <>
      <p className="font-mono break-words">
        {one.name}({one.arguments.map((argument, index) => (
          <span key={argument.name}>{index > 0 && ', '}<span className={argument === active ? 'font-bold text-link underline underline-offset-4' : ''}>{argument.name}{isOptional(argument) && '=…'}</span></span>
        ))})
      </p>
      <p>{active?.text ? <><b>{active.name}:</b> {active.text}</> : one.summary}</p>
    </>
  )
}

export default function CodeTab() {
  const frame = useApp(frameInHand)
  const frames = useApp(state => state.history.board.frames)
  const run = useApp(state => (frame ? state.runs[frame.id] : undefined))
  const count = useApp(state => (frame ? state.scenes[frame.id]?.length ?? 0 : 0))
  const isForeign = useApp(state => frame !== undefined && state.foreignIds.has(frame.id))
  const size = usePreferences(state => state.editorSize)
  const goTo = useUi(state => state.goTo)
  const isViewer = useUi(state => state.isViewer)
  const python = usePython()
  const [call, setCall] = useState<CallAtCursor | null>(null)

  if (!frame) {
    return (
      <div className="px-5 pt-1 space-y-3 text-sm">
        <p className="text-text-secondary">{frames.length === 0 ? 'Code belongs to a frame, and there is none yet. Add one with the tools on the board.' : 'Every frame has its own code. Which one do you want to see?'}</p>
        {frames.map(one => <button key={one.id} className="key w-full justify-start" onClick={() => select(one.id)}><Icon name="frame" className="w-4 h-4" />{nameOfFrame(one)}</button>)}
      </div>
    )
  }

  const { id, code, parameters } = frame
  const isDone = run?.status === 'done' && run.warnings.length === 0
  const start = () => {
    runByUser(id)
    showPicture()
  }
  const isWorking = run?.status === 'working'
  const error = run?.status === 'failed' && run.error.line !== null ? { line: run.error.line, message: run.error.message } : null
  return (
    <div className="relative h-full flex flex-col min-h-0">
      <div className="code-head flex items-center gap-2 pl-5 pr-2 pb-2">
        <div className="flex-1 min-w-0">
          <h2 className="truncate text-lg">{nameOfFrame(frame)}</h2>
          {/* What went well needs no box of its own, because the code needs the room */}
          {isDone && <p className="text-xs text-success">Done: {countText(count)}</p>}
        </div>
        <button className={`key ${isWorking ? '' : 'key-main'}`} onClick={() => (isWorking ? stopRun(id) : start())} disabled={python.state !== 'ready' && !isWorking} title={isWorking ? 'Stop the code' : 'Run this code (Ctrl+Enter)'}>
          <Icon name={isWorking ? 'stop' : 'run'} className="w-4 h-4" />{isWorking ? 'Stop' : 'Run'}
        </button>
      </div>
      {isForeign && <p className="message tone-warning mx-3 mb-2">This code comes from somebody else or from a connected app. It does not run before you press Run.</p>}
      {isViewer && <p className="message mx-3 mb-2 py-2! text-sm">You can read and run this code. <button className="link" onClick={() => openDialog('room')}>What do I need to change it?</button></p>}
      <div className="flex-1 min-h-32">
        <Suspense fallback={<pre tabIndex={0} className="h-full p-3 overflow-auto bg-board font-mono whitespace-pre-wrap" style={{ fontSize: size }}>{code}</pre>}>
          <Editor
            key={id} label={`Python code of ${nameOfFrame(frame)}`} code={code} size={size} sliders={parameters.map(({ name }) => name)}
            error={error} goTo={goTo?.id === id ? goTo : null} onArrive={() => useUi.setState({ goTo: null })}
            onChange={next => dispatch({ type: 'setCode', id, code: next })} onCall={setCall}
            onRun={() => { if (python.state === 'ready') start() }} onUndo={undoChange} onRedo={redoChange} mayChange={mayChange} isReadOnly={isViewer}
          />
        </Suspense>
      </div>
      <div className="code-foot">
        {run && <Results run={run} id={id} />}
        <div className={call ? '' : 'code-hint'}><Help call={call} /></div>
      </div>
    </div>
  )
}
