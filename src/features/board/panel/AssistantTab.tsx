import { useEffect, useRef } from 'react'
import { problemText } from '../../../ai/problemText'
import { hostOf } from '../../../ai/address'
import { PROVIDERS } from '../../../ai/provider'
import { nameOfFrame } from '../../../core/code/describe'
import { ask, newConversation, retry, stopAsking, useAssistant, type Entry } from '../../../store/assistant'
import { usePreferences } from '../../../store/preferences'
import { accessNow, loadProviders, useProviders } from '../../../store/providers'
import { useSignedIn } from '../../../store/signedIn'
import { useApp } from '../../../store/state'
import { openDialog } from '../../../store/ui'
import { useWish, WISHES, type WishName } from '../../../store/wishes'
import type { StoredAccess } from '../../../storage/keys'
import Icon from '../../../ui/Icon'
import Link from '../../../ui/Link'
import KeyProblem from '../../account/KeyProblem'
import { frameInHand } from '../running'
import AnswerText from './AnswerText'
import ProposalCard from './ProposalCard'

const openSettings = () => openDialog('assistant')

/** Nobody has given a key yet. A question from a button waits in the field, so that nothing is sent before the user has read where it goes. */
function Start({ isSignedIn }: { isSignedIn: boolean }) {
  const question = useWish(state => state.question)
  useEffect(() => { if (question !== null) useWish.setState({ question: null, draft: question }) }, [question])
  return (
    <div className="px-5 pt-1 pb-5 space-y-3 text-sm">
      <h2 className="text-lg">Ask an AI model</h2>
      <p>It explains what is on this board and changes it for you: “Show me why this matrix has no inverse.” You see every change first, and decide whether you keep it.</p>
      <p className="text-text-secondary">You need a key from Claude, OpenAI, Gemini or another provider. You pay them directly, often a few cents for a question. The key stays on this device and never comes to us. On another device you enter it again.</p>
      {isSignedIn
        ? <button className="key key-main" onClick={openSettings}><Icon name="spark" className="w-4 h-4" />Set up the assistant</button>
        : (
          <>
            <p className="text-text-secondary">You also need an account, because only you can open your key then. It is free.</p>
            <Link to={{ page: 'account' }} className="key key-main"><Icon name="user" className="w-4 h-4" />Sign in to use the assistant</Link>
          </>
        )}
    </div>
  )
}

function Line({ entry, who, canRetry }: { entry: Entry; who: string; canRetry: boolean }) {
  switch (entry.type) {
    case 'question': return <div className="ml-6 px-3.5 py-2.5 rounded-2xl bg-raised text-[0.9375rem] whitespace-pre-wrap break-words"><span className="sr-only">You: </span>{entry.text}</div>
    case 'answer': return <div><span className="sr-only">Assistant: </span><AnswerText text={entry.text} /></div>
    case 'step': return <p className="flex items-center gap-2 text-xs text-text-secondary"><Icon name="next" className="w-3.5 h-3.5" />{entry.text}</p>
    case 'note': return <p className="text-xs text-text-secondary">{entry.text}</p>
    case 'problem': return (
      <div role="alert" className="message tone-error text-text-primary">
        <p>{problemText(entry.kind, who, entry.seconds)}</p>
        {entry.detail && (
          <details className="mt-1 text-xs"><summary className="min-h-6">What {who} said</summary><p className="break-words">{entry.detail}</p></details>
        )}
        <div className="flex flex-wrap gap-2 mt-2">
          {canRetry && <button className="key" onClick={() => void retry()}>Try again</button>}
          {['wrong-key', 'not-allowed', 'no-credit', 'no-model', 'unreachable', 'too-long', 'other'].includes(entry.kind) && <button className="key" onClick={openSettings}>Settings</button>}
        </div>
      </div>
    )
  }
}

const dollars = (cost: number) => (cost < 0.01 ? 'less than $0.01' : `about $${cost.toFixed(2)}`)

/** What this conversation has used so far. */
function Used() {
  const { input, output } = useAssistant(state => state.usage)
  const cost = useAssistant(state => state.cost)
  if (input + output === 0) return null
  return <p>{(input + output).toLocaleString('en')} tokens{cost === null ? '. The price of this model is not known' : `, ${dollars(cost)}`}</p>
}

/** Questions that one asks often. */
function Shortcuts() {
  const frame = useApp(frameInHand)
  const hasError = useApp(state => frame !== undefined && state.runs[frame.id]?.status === 'failed')
  if (!frame) return null
  const names: WishName[] = [...(hasError ? ['fix' as const] : []), 'explain', 'exercise', ...(frame.code.trim() ? ['simplify' as const] : [])]
  return (
    <div role="group" aria-label={`Questions about ${nameOfFrame(frame)}`} className="flex gap-1.5 -mx-4 px-4 py-0.5 overflow-x-auto [scrollbar-width:none]">
      {names.map(name => <button key={name} className="key shrink-0 min-h-8! px-3! text-xs!" onClick={() => void ask(WISHES[name].question(nameOfFrame(frame)))}>{WISHES[name].label}</button>)}
    </div>
  )
}

function Conversation({ access }: { access: StoredAccess }) {
  const entries = useAssistant(state => state.entries)
  const status = useAssistant(state => state.status)
  const hasProposal = useAssistant(state => state.proposal !== null)
  const canRetry = useAssistant(state => state.canRetry)
  const wished = useWish(state => state.question)
  const text = useWish(state => state.draft)
  const end = useRef<HTMLDivElement>(null)
  const isIdle = status === 'idle'
  const who = access.provider === 'compatible' ? hostOf(access) : PROVIDERS[access.provider].label

  // A button elsewhere asked for this
  useEffect(() => {
    if (wished === null || !isIdle) return
    useWish.setState({ question: null })
    void ask(wished)
  }, [wished, isIdle])

  // The newest line stays in sight
  const newest = entries.at(-1)
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }) }, [newest, isIdle])

  const send = () => {
    if (!isIdle || text.trim() === '') return
    void ask(text)
    useWish.setState({ draft: '' })
  }

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex-1 min-h-36 overflow-y-auto px-4 pb-3">
        <div role="log" aria-label="Conversation" aria-busy={!isIdle} className="space-y-4">
          {entries.length === 0 && <p className="px-1 text-sm text-text-secondary">Ask about this board, or say what you want to see. You see every change first, and decide whether you keep it. The conversation is gone when you close or reload the page.</p>}
          {entries.map(entry => <Line key={entry.id} entry={entry} who={who} canRetry={canRetry && entry === newest} />)}
        </div>
        {!isIdle && <p role="status" className="mt-4 text-xs text-text-secondary animate-pulse">{status === 'running' ? 'Trying it with Python…' : `Waiting for ${access.modelLabel}…`}</p>}
        {isIdle && hasProposal && <div className="mt-4"><ProposalCard /></div>}
        <div ref={end} className="h-px" />
      </div>
      <div className="shrink-0 px-4 pt-2 pb-3 space-y-2 border-t">
        {isIdle && <Shortcuts />}
        <form className="flex items-end gap-2" onSubmit={event => { event.preventDefault(); send() }}>
          <textarea
            className="field py-2! max-h-40 resize-none [field-sizing:content]" rows={1} aria-label="Your question" placeholder="Ask, or say what to show" value={text}
            onChange={({ target }) => useWish.setState({ draft: target.value })}
            onKeyDown={event => {
              // Enter also ends a word that is written with an input method
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
              event.preventDefault()
              send()
            }}
          />
          {isIdle
            ? <button type="submit" className="key key-main" disabled={text.trim() === ''}>Ask</button>
            : <button type="button" className="key" onClick={stopAsking}><Icon name="stop" className="w-4 h-4" />Stop</button>}
        </form>
        <div className="text-xs text-text-secondary space-y-1">
          {/* All of it before the first question, and after that the conversation needs the room */}
          <p>{entries.length === 0 ? 'Your question, this board and what its code prints go to ' : 'Questions and the board go to '}<b className="font-medium">{hostOf(access)}</b>{entries.length === 0 && ' with your key'}.</p>
          <div className="flex flex-wrap items-center gap-x-4">
            <Used />
            <button className="link min-h-6" onClick={openSettings}>{access.modelLabel}<span className="sr-only">: change the model or the key</span></button>
            {entries.length > 0 && <button className="link min-h-6" onClick={newConversation}>New conversation</button>}
          </div>
        </div>
      </div>
    </div>
  )
}

export default function AssistantTab() {
  const chosen = usePreferences(state => state.assistant)
  const isSignedIn = useSignedIn(state => state.accountId !== null)
  const isKnown = useProviders(state => state.isKnown)
  const problem = useProviders(state => state.problem)
  const access = useProviders(state => accessNow(state, chosen))
  useEffect(() => { if (isSignedIn && !isKnown) void loadProviders() }, [isSignedIn, isKnown])
  if (!isSignedIn) return <Start isSignedIn={false} />
  if (!isKnown) return <div className="px-5 pt-1 pb-5">{problem ? <KeyProblem text={problem} /> : <p role="status" className="text-sm text-text-secondary">Opening your key…</p>}</div>
  return access ? <Conversation access={access} /> : <Start isSignedIn />
}
