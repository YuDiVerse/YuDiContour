import { useEffect, useId, useRef, useState } from 'react'
import { checkAddress, hostOf } from '../../ai/address'
import { problemText } from '../../ai/problemText'
import { PROVIDERS, ProviderProblem, type Model, type ProviderName } from '../../ai/provider'
import { prefer, usePreferences } from '../../store/preferences'
import { chooseModel, forgetAccess, loadProviders, saveAccess, testAccess, useProviders } from '../../store/providers'
import type { StoredAccess } from '../../storage/keys'
import { Checkbox, Choice } from '../../ui/fields'
import Icon from '../../ui/Icon'
import KeyProblem from './KeyProblem'

/** Keys for AI providers. Nothing here is ever sent to us. */

const labelOf = (provider: ProviderName, address?: string) => (provider === 'compatible' ? hostOf({ provider, address }) || 'This address' : PROVIDERS[provider].label)

function reasonOf(error: unknown, who: string): string {
  if (error instanceof ProviderProblem) return error.kind === 'other' && error.detail ? `${problemText('other', who)} It said: ${error.detail}` : problemText(error.kind, who, error.seconds)
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

/** One request at a time. It ends with the window. */
function useRequest() {
  const [state, setState] = useState<{ isBusy: boolean; problem?: string; success?: string }>({ isBusy: false })
  const stop = useRef<AbortController>(undefined)
  useEffect(() => () => stop.current?.abort(), [])
  const run = async (who: string, work: (signal: AbortSignal) => Promise<string>) => {
    const own = stop.current = new AbortController()
    setState({ isBusy: true })
    try {
      const success = await work(own.signal)
      if (!own.signal.aborted) setState({ isBusy: false, success })
    } catch (error) {
      if (!own.signal.aborted) setState({ isBusy: false, problem: reasonOf(error, who) })
    }
  }
  return { ...state, run }
}

const Outside = ({ to, children }: { to: string; children: string }) => <a className="link" href={to} target="_blank" rel="noreferrer">{children}</a>

/** For a provider without a key. */
function NewKey({ provider, onModels }: { provider: ProviderName; onModels: (models: Model[]) => void }) {
  const [key, setKey] = useState('')
  const [address, setAddress] = useState('')
  const [isForTab, setIsForTab] = useState(false)
  const { isBusy, problem, run } = useRequest()
  const help = useId()
  const { keyPage, limitPage } = PROVIDERS[provider]
  const isOther = provider === 'compatible'
  const checked = isOther ? checkAddress(address) : null
  const host = checked?.ok ? hostOf({ provider, address: checked.address }) : ''
  const isReady = isOther ? address.trim() !== '' : key.trim() !== ''
  return (
    <form
      className="space-y-4" aria-label={`Key for ${PROVIDERS[provider].label}`}
      onSubmit={event => {
        event.preventDefault()
        void run(labelOf(provider, address), async signal => {
          onModels(await saveAccess({ provider, key, ...(isOther && { address }) }, isForTab, signal))
          return ''
        })
      }}
    >
      {isOther && (
        <div>
          <label className="block text-sm font-medium" htmlFor={`${help}-address`}>Address</label>
          <input id={`${help}-address`} aria-describedby={`${help}-hint`} className="field mt-1 font-mono text-sm!" type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://openrouter.ai/api/v1" value={address} onChange={({ target }) => setAddress(target.value)} />
          <p id={`${help}-hint`} className="mt-1 text-xs text-text-secondary">OpenRouter, or a model on this computer such as Ollama at http://localhost:11434/v1. It has to speak the Chat Completions API of OpenAI and allow requests from this page. Your browser can ask you first.</p>
        </div>
      )}
      {checked && !checked.ok && address.trim() !== '' && <p className="message tone-warning">{checked.message}</p>}
      <label className="block text-sm font-medium">
        Key{isOther && ', if it needs one'}
        <input className="field mt-1 font-mono text-sm!" type="password" autoComplete="off" spellCheck={false} aria-describedby={help} value={key} onChange={({ target }) => setKey(target.value)} />
      </label>
      <div id={help} className="text-sm text-text-secondary space-y-2">
        {keyPage && <p>Make a key only for Contour <Outside to={keyPage}>{`at ${PROVIDERS[provider].label}`}</Outside>, so that you can turn it off alone.</p>}
        <p>{limitPage ? <><Outside to={limitPage}>Set a spending limit</Outside> there.</> : 'Set a spending limit there, if it costs money.'} You pay the provider for each question.</p>
      </div>
      <Checkbox label="Only until I close the tab" help="Good for a computer that others use too." isOn={isForTab} onChange={setIsForTab} />
      {host && <p className="message tone-warning text-text-primary">Your key, your questions and your board will go to <b>{host}</b>. Go on only if you trust it.</p>}
      {problem && <p role="alert" className="message tone-error text-text-primary">{problem}</p>}
      <button className="key key-main" disabled={!isReady || isBusy || (checked !== null && !checked.ok)}>{isBusy ? 'Testing…' : host ? `Save and use ${host}` : 'Save and test'}</button>
    </form>
  )
}

/** For a provider that has one. */
function KnownKey({ access, models, onModels }: { access: StoredAccess; models: readonly Model[] | null; onModels: (models: Model[]) => void }) {
  const { provider, key, address, model, modelLabel, isForTab } = access
  const { isBusy, problem, success, run } = useRequest()
  const id = useId()
  const who = labelOf(provider, address)
  const test = () => run(who, async signal => {
    const found = await testAccess({ provider, key, address }, signal)
    onModels(found)
    return `The key works. ${found.length === 1 ? 'There is 1 model' : `There are ${found.length} models`} for you.`
  })
  const forget = () => run(who, async () => {
    await forgetAccess(provider).catch(() => { throw new Error('The browser could not delete the key. Clear the data of this page in the settings of the browser.') })
    return ''
  })
  const list = models?.some(({ id }) => id === model) ? models : [{ id: model, label: modelLabel }, ...(models ?? [])]
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-sm"><Icon name="lock" className="w-4 h-4" />{key ? 'Your key is saved' : 'The address is saved'} {isForTab ? 'until you close this tab' : 'in this browser'}{key && ', encrypted'}. It goes to {hostOf(access)}.</p>
      <div>
        <label className="block text-sm font-medium" htmlFor={id}>Model</label>
        <select id={id} aria-describedby={`${id}-hint`} className="field mt-1 text-sm" value={model} onChange={({ target }) => { const found = list.find(({ id }) => id === target.value); if (found) void chooseModel(provider, found) }}>
          {list.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
        <p id={`${id}-hint`} className="mt-1 text-xs text-text-secondary">{models ? 'A larger model understands more, and costs more.' : 'Test the key to see the other models.'}</p>
      </div>
      {access.price && <p className="text-xs text-text-secondary">About ${access.price.input} for a million tokens that it reads, and ${access.price.output} for those that it writes.{access.price.long && ` A request with more than ${access.price.long.over.toLocaleString('en')} tokens costs more.`} The page of the provider has the exact price.</p>}
      {problem && <p role="alert" className="message tone-error text-text-primary">{problem}</p>}
      {success && <p role="status" className="message tone-success text-text-primary">{success}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="key" onClick={() => void test()} disabled={isBusy}>{isBusy ? 'Testing…' : 'Test the key'}</button>
        <button className="key key-danger" onClick={() => void forget()}><Icon name="trash" className="w-4 h-4" />Forget the key</button>
      </div>
    </div>
  )
}

function Providers() {
  const entries = useProviders(state => state.entries)
  const preferred = usePreferences(state => state.assistant)
  const [provider, setProvider] = useState<ProviderName>(entries[preferred] ? preferred : (Object.keys(entries)[0] as ProviderName | undefined) ?? preferred)
  const [models, setModels] = useState<Partial<Record<ProviderName, Model[]>>>({})
  const access = entries[provider]
  const keep = (found: Model[]) => setModels(all => ({ ...all, [provider]: found }))
  const choose = (next: ProviderName) => {
    setProvider(next)
    if (entries[next]) prefer({ assistant: next })
  }
  return (
    <>
      <Choice
        label="Provider" value={provider} onChange={choose}
        options={(Object.keys(PROVIDERS) as ProviderName[]).map(name => ({ value: name, text: name === 'compatible' ? 'Other' : PROVIDERS[name].label }))}
      />
      {access ? <KnownKey key={provider} access={access} models={models[provider] ?? null} onModels={keep} /> : <NewKey key={provider} provider={provider} onModels={keep} />}
    </>
  )
}

/** For who is signed in. */
export default function AssistantKeys() {
  const isKnown = useProviders(state => state.isKnown)
  const problem = useProviders(state => state.problem)
  useEffect(() => { if (!isKnown) void loadProviders() }, [isKnown])
  return (
    <div className="space-y-5">
      <p className="message text-sm"><b className="font-medium">Your key stays on this device.</b> It is not saved in your account, so on another device or in another browser you enter a key again.</p>
      <p className="text-sm text-text-secondary">Here it opens only while you are signed in to this account. It is still here after you sign out and in again. It goes straight to the provider that it belongs to, and never to us, into a board or to the code of a board. With each question, the open board goes to that provider too.</p>
      {isKnown ? <Providers /> : problem ? <KeyProblem text={problem} /> : <p className="text-sm text-text-secondary">Loading…</p>}
    </div>
  )
}
