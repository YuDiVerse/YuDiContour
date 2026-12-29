import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isSame, type Tree } from '../core/formula/tree'
import { Choice } from '../ui/fields'
import { lazyPart } from '../ui/lazyPart'
import ThemeButton from '../ui/ThemeButton'
import Editor from './Editor'
import { Latex } from './Latex'
import { goalOf, nextRun, reportOf, resultText, startOf, storedResults, storeResults, TASKS, WAY_NAMES, WAYS, type Input, type Result, type Way } from './tasks'

const MathLiveField = lazyPart('field of MathLive', () => import('./MathLiveField'))
const NOTHING = startOf({ name: '', goal: '' })

/** One formula that is being written, or one that is done. */
interface Run { task: number; way: Way; key: number; done: Result | null }

const deviceText = () => `${window.innerWidth} by ${window.innerHeight} pixels, ${matchMedia('(pointer: coarse)').matches ? 'touch screen' : 'mouse'}`

/** A trial for the owner: which way of writing a formula is the best one. It sends nothing anywhere. */
export default function TrialPage() {
  const [way, setWay] = useState<Way>('both')
  const [run, setRun] = useState<Run | null>(null)
  const [results, setResults] = useState(storedResults)
  const [hasCopied, setHasCopied] = useState(false)
  const inputs = useRef(new Set<Input>())
  const count = useRef(0)
  const startedAt = useRef(0)
  const top = useRef<HTMLElement>(null)

  const task = run && TASKS[run.task]
  const goal = useMemo(() => (task ? goalOf(task) : null), [task])
  const start = useMemo(() => (task ? startOf(task) : NOTHING), [task])
  const next = nextRun(results)
  useEffect(() => storeResults(results), [results])

  const begin = (index: number, by: Way) => {
    inputs.current.clear()
    top.current?.scrollIntoView({ block: 'start' })
    setWay(by)
    startedAt.current = performance.now()
    setRun({ task: index, way: by, key: ++count.current, done: null })
  }
  const onInput = useCallback((input: Input) => { inputs.current.add(input) }, [])
  const onChange = useCallback((tree: Tree, wrong: number) => {
    if (!run || run.done || !goal || !isSame(tree, goal)) return
    const done: Result = { task: run.task, way: run.way, seconds: (performance.now() - startedAt.current) / 1000, wrong, inputs: [...inputs.current].sort() }
    setRun({ ...run, done })
    setResults(all => [...all.filter(one => one.task !== done.task || one.way !== done.way), done])
  }, [run, goal])

  const fieldKey = `${way} ${run?.key ?? 'free'}`
  return (
    <main className="min-h-full flex flex-col gap-4 p-4 sm:p-6 max-w-6xl mx-auto">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl">Formula editor, a trial</h1>
          <p className="mt-2 text-text-secondary">Write five formulas in three ways. The page measures the time and counts the steps you took back. It sends nothing anywhere.</p>
        </div>
        <ThemeButton />
      </header>

      <section ref={top} aria-label="Task" className="scroll-mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 min-h-20">
        {run && task ? (
          <>
            <div>
              <h2 className="text-lg">{run.task + 1}. {task.name} <span className="text-text-secondary">{WAYS[run.way].name}</span></h2>
              <p role="status" className="text-sm text-text-secondary">{run.done ? `Done: ${resultText(run.done)}` : task.start ? 'Change the formula so that it looks like this one' : 'Write this formula'}</p>
            </div>
            <div className="px-4 py-2 rounded-2xl bg-raised" role="img" aria-label={`Goal: ${task.goal}`}><Latex latex={`\\displaystyle ${task.goal}`} size={30} /></div>
            <div className="flex gap-2">
              {run.done && next && <button className="key key-main" onClick={() => begin(next.task, next.way)}>Next: {next.task + 1}, {WAYS[next.way].name}</button>}
              <button className="key" onClick={() => begin(run.task, run.way)}>Again</button>
              <button className="key" onClick={() => setRun(null)}>{run.done ? 'Close' : 'Stop'}</button>
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0 max-w-full"><Choice label="Way" isLabelHidden options={WAY_NAMES.map(name => ({ value: name, text: WAYS[name].name }))} value={way} onChange={setWay} /></div>
            <p className="text-sm text-text-secondary flex-1 min-w-60">Try each way first, as long as you like. {WAYS[way].help}</p>
            {next && <button className="key key-main" onClick={() => begin(next.task, next.way)}>Start with task {next.task + 1}</button>}
          </>
        )}
      </section>

      {/* A run begins with a new field, and the one that is done stays to look at */}
      {way === 'mathlive'
        ? <Suspense fallback={<p role="status" className="flex-1 min-h-[26rem]">Loading MathLive…</p>}><MathLiveField key={fieldKey} start={start} onChange={onChange} onInput={onInput} onReady={() => { startedAt.current = performance.now() }} /></Suspense>
        : <Editor key={fieldKey} way={way} start={start} onChange={onChange} onInput={onInput} />}
      {run && <p className="text-sm text-text-secondary">{WAYS[run.way].help}</p>}

      <section className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="text-left font-semibold pb-2">Results on this device</caption>
          <thead><tr>{['Task', ...WAY_NAMES.map(name => WAYS[name].name)].map(text => <th key={text} scope="col" className="text-left font-medium p-2 text-text-secondary">{text}</th>)}</tr></thead>
          <tbody>
            {TASKS.map((one, index) => (
              <tr key={one.name} className="border-t">
                <th scope="row" className="text-left font-medium p-2">{index + 1}. {one.name}</th>
                {WAY_NAMES.map(name => {
                  const result = results.find(each => each.task === index && each.way === name)
                  return <td key={name} className="p-1"><button className="key key-flat text-sm" onClick={() => begin(index, name)} aria-label={`Task ${index + 1}, ${WAYS[name].name}: ${result ? resultText(result) : 'start'}`}>{result ? resultText(result) : 'Start'}</button></td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-2 pt-3">
          <button className="key" disabled={results.length === 0} onClick={() => { navigator.clipboard.writeText(reportOf(results, deviceText())).then(() => setHasCopied(true), () => setHasCopied(false)) }}>{hasCopied ? 'Copied' : 'Copy the results'}</button>
          <button className="key" disabled={results.length === 0} onClick={() => { setResults([]); setHasCopied(false) }}>Delete the results</button>
        </div>
      </section>
    </main>
  )
}
