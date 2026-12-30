import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer, Question, ToolCall, Turn } from '../../src/ai/provider'
import { runByUser, undoChange, dispatch, markForeign, startTrial, endTrial } from '../../src/store/actions'
import { ask, changedSince, keepProposal, newConversation, rejectProposal, retry, stopAsking, useAssistant } from '../../src/store/assistant'
import { useProviders } from '../../src/store/providers'
import { useApp } from '../../src/store/state'
import { done, failed, python } from './fakePython'
import { frameNow, frameOf, startWith } from './helpers'
import { wish, useWish } from '../../src/store/wishes'

vi.mock('../../src/runtime/python', async () => (await import('./fakePython')).python)

const model = vi.hoisted(() => ({ ask: null as unknown }))
vi.mock('../../src/ai/provider', async original => ({ ...await original<object>(), adapterFor: async () => ({ ask: model.ask }) }))
const { ProviderProblem } = await import('../../src/ai/provider')

const KEY = 'a-key-that-no-pattern-knows'
const usage = { input: 1000, cached: 0, kept: 0, output: 100 }
const say = (text: string, parts: Partial<Answer> = {}): Answer => ({ text, calls: [], end: 'done', items: [text], usage, ...parts })
let calls = 0
const use = (...list: [string, unknown][]): Answer => say('', { end: 'tools', calls: list.map(([name, input]): ToolCall => ({ id: `call${++calls}`, name, input })) })

/** The model gives these answers, one after the other. Returns what it was asked. */
function answers(...list: (Answer | Error | ((question: Question) => Promise<Answer>))[]): Question[] {
  const questions: Question[] = []
  model.ask = async (question: Question) => {
    questions.push(question)
    const next = list[Math.min(questions.length, list.length) - 1]
    if (next instanceof Error) throw next
    const answer = typeof next === 'function' ? await next(question) : next
    if (answer.text) question.onText(answer.text)
    return answer
  }
  return questions
}

const now = () => useAssistant.getState()
const board = () => useApp.getState().history.board
const said = () => now().entries.map(entry => (entry.type === 'problem' ? `problem: ${entry.kind}` : `${entry.type}: ${entry.text}`))
const lastTurn = (question: Question) => JSON.stringify(question.turns.at(-1))
const ADD = ['add_frame', { name: 'Sine', mode: '2d', code: "plot('sin(x)', -3, 3)" }] as [string, unknown]

beforeEach(() => {
  newConversation()
  python.runPython.mockReset().mockResolvedValue(done([{ type: 'vector', start: [0, 0], end: [1, 2], color: '#ff0000' } as never]))
  startWith(frameOf('aaaaaaaa-one', { name: 'One', code: 'draw([1, 1])' }))
  useProviders.setState({ isKnown: true, entries: { claude: { provider: 'claude', key: KEY, model: 'claude-opus-5-6', modelLabel: 'Claude Opus 5.6', isForTab: false, price: { input: 4, output: 20 } } } })
})

describe('a question', () => {
  it('goes with the board, which is only sent again when it is different', async () => {
    const questions = answers(say('It is a vector.'))
    await ask('What is this?')
    expect(said()).toEqual(['question: What is this?', 'answer: It is a vector.'])
    expect(lastTurn(questions[0])).toContain('draw([1, 1])')
    expect(lastTurn(questions[0])).toContain('The user has selected the frame \\"aaaaaaaa\\"')
    await ask('And now?')
    expect(lastTurn(questions[1])).not.toContain('draw([1, 1])')
    dispatch({ type: 'setCode', id: 'aaaaaaaa-one', code: 'draw([2, 2])' })
    await ask('And now?')
    expect(lastTurn(questions[2])).toContain('draw([2, 2])')
    // What was sent before stays as it was
    expect(questions[2].turns.slice(0, 4)).toEqual([...questions[1].turns, expect.objectContaining({ role: 'assistant' })])
    expect(new Set(questions.map(({ instructions }) => instructions)).size).toBe(1)
  })

  it('counts the tokens and the cost', async () => {
    answers(say('Yes'))
    await ask('Is it?')
    await ask('Is it?')
    expect(now().usage).toEqual({ input: 2000, cached: 0, kept: 0, output: 200 })
    expect(now().cost).toBeCloseTo(2 * (0.004 + 0.002))
    useProviders.setState(({ entries }) => ({ entries: { claude: { ...entries.claude!, price: undefined } } }))
    await ask('Is it?')
    expect(now().cost).toBeNull()
  })

  it('never has a key in it, wherever the user wrote one', async () => {
    dispatch({ type: 'setCode', id: 'aaaaaaaa-one', code: `# ${KEY}` })
    python.runPython.mockResolvedValue(done([], { output: `printed ${KEY}` }))
    const questions = answers(use(['calculate', { code: 'print(1)' }]), say('Yes'))
    await ask(`Is ${KEY} my key?`)
    expect(questions).toHaveLength(2)
    expect(JSON.stringify(questions.map(({ turns, instructions, tools }) => ({ turns, instructions, tools })))).not.toContain(KEY)
  })

  it('gets the arguments of the functions that the instructions only name', async () => {
    const questions = answers(use(['read_functions', { group: 'Statistics' }], ['read_functions', { group: 'Cooking' }]), say('Yes'))
    await ask('Show me a p-value')
    expect(questions[0].instructions).not.toContain('draw_p_value(2.1')
    expect(lastTurn(questions[1])).toContain('draw_p_value(2.1')
    expect(lastTurn(questions[1])).toContain('The input is not right')
    expect(python.runPython).not.toHaveBeenCalled()
  })

  it('never has a part of a key either, where a printed text ends', async () => {
    python.runPython.mockResolvedValue(done([], { output: `${'.'.repeat(3990)}${KEY}` }))
    const questions = answers(use(['calculate', { code: 'print(1)' }], ['run_frame', { frame: 'One' }]), say('Yes'))
    await ask('What does it print?')
    expect(lastTurn(questions[1]).match(/\.{3990}\[hidden/g)).toHaveLength(2)
    expect(lastTurn(questions[1])).not.toContain(KEY.slice(0, 5))
  })
})

describe('a proposal', () => {
  it('leaves the board as it is, and is one step of undo when the user keeps it', async () => {
    const before = useApp.getState().history
    answers(use(ADD, ['set_code', { frame: 'One', code: 'draw([3, 1])' }]), say('Here it is.'))
    await ask('Show me a sine')
    expect(useApp.getState().history).toBe(before)
    expect(now().proposal).toMatchObject({ changedIds: [expect.any(String), 'aaaaaaaa-one'] })
    expect(now().proposal!.board.frames).toHaveLength(2)

    expect(keepProposal()).toBe(true)
    expect(now().proposal).toBeNull()
    expect(board().frames.map(({ name, code }) => [name, code])).toEqual([['One', 'draw([3, 1])'], ['Sine', "plot('sin(x)', -3, 3)"]])
    expect(useApp.getState().history.past).toHaveLength(before.past.length + 1)
    // Both run, now on the board
    await vi.waitFor(() => expect(Object.values(useApp.getState().runs).filter(({ status }) => status === 'done').length + Object.keys(useApp.getState().scenes).length).toBeGreaterThanOrEqual(2))
    undoChange()
    expect(board()).toEqual(before.board)
  })

  it('leaves nothing behind when the user rejects it, and the model hears of it', async () => {
    const before = useApp.getState()
    const questions = answers(use(ADD), say('Here it is.'), say('All right.'))
    await ask('Show me a sine')
    rejectProposal()
    const after = useApp.getState()
    for (const key of ['history', 'scenes', 'runs', 'drawnBy', 'selectedId', 'notices', 'foreignIds'] as const) expect(after[key], key).toBe(before[key])
    expect(now().proposal).toBeNull()
    await ask('Something else')
    expect(lastTurn(questions[2])).toContain('did not keep your last proposal')
    expect(lastTurn(questions[2])).not.toContain('Sine')
  })

  it('can be made better with the next question', async () => {
    const questions = answers(use(ADD), say('Here it is.'), use(['set_code', { frame: 'Sine', code: "plot('cos(x)', -3, 3)" }]), say('Now a cosine.'))
    await ask('Show me a sine')
    dispatch({ type: 'changeFrame', id: 'aaaaaaaa-one', changes: { name: 'Renamed' } })
    await ask('A cosine is better')
    expect(lastTurn(questions[2])).toContain('with your proposal')
    expect(lastTurn(questions[2])).toContain('Renamed')
    keepProposal()
    expect(board().frames.map(({ name, code }) => [name, code])).toEqual([['Renamed', 'draw([1, 1])'], ['Sine', "plot('cos(x)', -3, 3)"]])
    undoChange()
    expect(board().frames.map(({ name }) => name)).toEqual(['Renamed'])
  })

  it('knows what the user changed since then, and fits no more when the frame is gone', async () => {
    answers(use(['set_code', { frame: 'One', code: 'draw([3, 1])' }]), say('Done.'))
    await ask('Longer')
    expect(changedSince(now().proposal!, board())).toEqual([])
    dispatch({ type: 'setCoordinates', id: 'aaaaaaaa-one', coordinates: { type: 'polar' } })
    expect(changedSince(now().proposal!, board())).toEqual(['One'])
    undoChange()
    dispatch({ type: 'setCode', id: 'aaaaaaaa-one', code: 'draw([9, 9])' })
    expect(changedSince(now().proposal!, board())).toEqual(['One'])
    dispatch({ type: 'deleteFrames', ids: ['aaaaaaaa-one'] })
    expect(keepProposal()).toBe(false)
    expect(useApp.getState().notices[0].text).toContain('does not fit to the board any more')
    expect(now().proposal).not.toBeNull()
  })

  it('knows what the user changed while the model was still working', async () => {
    const answer = use(['set_code', { frame: 'One', code: 'draw([3, 1])' }])
    answers(async () => { dispatch({ type: 'setCode', id: 'aaaaaaaa-one', code: 'draw([9, 9])' }); return answer }, say('Done.'))
    await ask('Longer')
    expect(changedSince(now().proposal!, board())).toEqual(['One'])
  })

  it('counts a change before the next question only when the model did not see it', async () => {
    startWith(frameOf('aaaaaaaa-one', { name: 'One' }), frameOf('bbbbbbbb-two', { name: 'Two' }))
    answers(use(['set_code', { frame: 'One', code: 'draw([3, 1])' }]), say('Done.'), use(['set_code', { frame: 'Two', code: 'draw([3, 2])' }]), say('Done.'))
    await ask('Longer')
    for (const id of ['aaaaaaaa-one', 'bbbbbbbb-two']) dispatch({ type: 'setCode', id, code: 'draw([9, 9])' })
    await ask('The other one too')
    // It saw the new code of Two, but of One only its own
    expect(changedSince(now().proposal!, board())).toEqual(['One'])
  })

  it('is gone with the next question when it does not fit any more, and both hear of it', async () => {
    const questions = answers(use(['set_code', { frame: 'One', code: 'draw([3, 1])' }]), say('Done.'), say('Yes.'))
    await ask('Longer')
    dispatch({ type: 'deleteFrames', ids: ['aaaaaaaa-one'] })
    await ask('And now?')
    expect(now().proposal).toBeNull()
    expect(said()).toContain('note: The proposal did not fit to the board any more, so it is gone.')
    expect(lastTurn(questions[2])).toContain('did not fit to it any more')
  })

  it('runs the frames inside one that becomes 3D, and again on the board', async () => {
    const inside = frameOf('bbbbbbbb-two', { name: 'Two', code: 'draw([2, 2])', parentId: 'aaaaaaaa-one' })
    startWith(frameOf('aaaaaaaa-one', { name: 'One', code: 'draw([1, 1])' }), inside)
    const questions = answers(use(['change_frame', { frame: 'One', mode: '3d' }]), say('Done.'))
    await ask('In space')
    expect(python.runPython.mock.calls.map(([{ frame, view }]) => [frame, view.mode])).toEqual([['apart-aaaaaaaa-one', '3d'], ['apart-bbbbbbbb-two', '3d']])
    expect(lastTurn(questions[1])).toContain('inside it is different too')
    expect(now().proposal!.changedIds).toEqual(['aaaaaaaa-one', 'bbbbbbbb-two'])
    python.runPython.mockClear()
    keepProposal()
    await vi.waitFor(() => expect(python.runPython.mock.calls.map(([{ frame }]) => frame)).toEqual(['aaaaaaaa-one', 'bbbbbbbb-two']))
  })

  it('has nothing of an open form in it', async () => {
    startTrial(frameOf('trial', { name: 'Trial' }))
    const questions = answers(use(ADD), say('Done.'))
    await ask('Show me a sine')
    expect(lastTurn(questions[0])).not.toContain('Trial')
    expect(now().proposal!.board.frames.map(({ name }) => name)).toEqual(['One', 'Sine'])
    endTrial(null)
  })
})

describe('the work of the model', () => {
  it('gets errors and corrects them', async () => {
    python.runPython.mockResolvedValueOnce(failed("name 'sin' is not defined", 2))
    const questions = answers(use(['set_code', { frame: 'One', code: 'plot(sin, 0, 1)' }]), use(['set_code', { frame: 'One', code: "plot('sin(x)', 0, 1)" }]), say('Done.'))
    await ask('A sine')
    expect(questions[1].turns.at(-1)).toMatchObject({ role: 'results', results: [{ isError: true, text: expect.stringContaining("Line 2: name 'sin' is not defined") }] })
    expect(questions[2].turns.at(-1)).toMatchObject({ role: 'results', results: [{ isError: false, text: expect.stringContaining('Vector (1, 2)') }] })
    expect(now().proposal!.runs['aaaaaaaa-one'].facts.error).toBeUndefined()
  })

  it('runs a frame once after all changes of a round, under a name of its own', async () => {
    answers(use(['set_code', { frame: 'One', code: 'draw([a, 1])' }], ['set_sliders', { frame: 'One', sliders: [{ name: 'a', value: 2 }] }]), say('Done.'))
    await ask('With a slider')
    expect(python.runPython).toHaveBeenCalledTimes(1)
    expect(python.runPython.mock.calls[0][0]).toMatchObject({ frame: 'apart-aaaaaaaa-one', code: 'draw([a, 1])', sliders: { a: 2 } })
  })

  it('ends after five rounds of tools', async () => {
    const questions = answers(use(['calculate', { code: 'print(1)' }]))
    await ask('Count')
    expect(questions).toHaveLength(6)
    expect(lastTurn(questions[5])).toContain('the last round of tools')
    expect(python.runPython).toHaveBeenCalledTimes(5)
    expect(said().at(-1)).toContain('It stopped after 5 rounds')
    // The conversation can go on: every call has a result
    const next = answers(say('Yes'))
    await ask('Go on')
    expect(next[0].turns.at(-2)).toMatchObject({ role: 'results' })
  })

  it('does not use an input that was cut off', async () => {
    const cut = use(['set_code', { frame: 'One', code: 'draw([1' }])
    const questions = answers({ ...cut, end: 'cut-off' }, use(['set_code', undefined]), say('It did not work.'))
    await ask('Write much')
    expect(python.runPython).not.toHaveBeenCalled()
    expect(now().proposal).toBeNull()
    expect(lastTurn(questions[1])).toContain('too long')
    expect(JSON.stringify(questions[1].turns)).not.toContain('draw([1\\"')
    expect(lastTurn(questions[2])).toContain('no complete JSON')
  })

  it('answers a wrong tool or input with the reason', async () => {
    const questions = answers(use(['publish_board', {}], ['set_code', { frame: 'nowhere', code: '' }], ['add_frame', { name: 'A' }]), say('Sorry.'))
    await ask('Publish it')
    const { results } = questions[1].turns.at(-1) as Extract<Turn, { role: 'results' }>
    expect(results.map(({ isError }) => isError)).toEqual([true, true, true])
    expect(results.map(({ text }) => text)).toEqual([expect.stringContaining('There is no tool with this name'), expect.stringContaining('There is no frame'), expect.stringContaining('input.mode')])
  })

  it('does not run the code of a stranger', async () => {
    markForeign(['aaaaaaaa-one'])
    const questions = answers(use(['run_frame', { frame: 'One' }], ['set_code', { frame: 'One', code: 'draw([1, 1]) # changed' }]), say('Look at it first.'))
    await ask('Run it')
    expect(lastTurn(questions[0])).toContain('It runs after they press Run')
    expect(python.runPython).not.toHaveBeenCalled()
    keepProposal()
    expect(useApp.getState().foreignIds.has('aaaaaaaa-one')).toBe(true)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(python.runPython).not.toHaveBeenCalled()
    runByUser('aaaaaaaa-one')
    await vi.waitFor(() => expect(python.runPython).toHaveBeenCalledTimes(1))
  })
})

describe('when it goes wrong', () => {
  it('can try again, without the work that is done', async () => {
    const questions = answers(use(ADD), new ProviderProblem('busy'), say('Here it is.'))
    await ask('A sine')
    expect(said().at(-1)).toBe('problem: busy')
    expect(now()).toMatchObject({ status: 'idle', canRetry: true })
    expect(now().proposal!.changedIds).toHaveLength(1)
    await retry()
    expect(questions[2].turns).toEqual(questions[1].turns)
    expect(python.runPython).toHaveBeenCalledTimes(1)
    expect(said().at(-1)).toBe('answer: Here it is.')
  })

  it('forgets a question that the model refused', async () => {
    const questions = answers(say('I ', { end: 'refused' }), say('Yes.'))
    await ask('Something bad')
    expect(said().at(-1)).toBe('problem: refused')
    expect(now().canRetry).toBe(false)
    await ask('What is this?')
    expect(JSON.stringify(questions[1].turns)).not.toContain('Something bad')
    expect(lastTurn(questions[1])).toContain('draw([1, 1])')
  })

  it('shows nothing of an error that it does not know', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    answers(new Error(`secret ${KEY}`))
    await ask('What?')
    expect(said().at(-1)).toBe('problem: other')
    expect(JSON.stringify([now().entries, log.mock.calls])).not.toContain(KEY)
    log.mockRestore()
  })

  it('stops while the model writes, and while Python works', async () => {
    const waits = ({ signal }: Question) => new Promise<Answer>((_, reject) => { signal.addEventListener('abort', () => reject(new ProviderProblem('stopped'))) })
    answers(waits)
    const first = ask('Slow')
    await vi.waitFor(() => expect(now().status).toBe('thinking'))
    stopAsking()
    await first
    expect(said().at(-1)).toBe('note: Stopped.')

    let end = (_: ReturnType<typeof done>) => {}
    python.runPython.mockImplementation(() => new Promise(resolve => { end = resolve }))
    python.stopPython.mockImplementation(() => end({ type: 'stopped', reason: 'user', message: 'Stopped' } as never))
    const questions = answers(use(ADD), say('And now?'))
    const second = ask('A sine')
    await vi.waitFor(() => expect(python.runPython).toHaveBeenCalled())
    stopAsking()
    await second
    expect(now().status).toBe('idle')
    python.stopPython.mockReset()
    await ask('Go on')
    // The call has a result, and the provider accepts the conversation
    expect(questions[1].turns.map(({ role }) => role).slice(-3)).toEqual(['assistant', 'results', 'user'])
  })

  it('has no empty answer in the conversation, which the providers would refuse', async () => {
    const questions = answers(say(' '), say('Yes.'))
    await ask('What is this?')
    expect(said().at(-1)).toContain('The model gave no answer')
    await ask('Really?')
    expect(questions[1].turns.map(({ role }) => role)).toEqual(['user', 'user'])
  })

  it.each([['calculate', { code: 'print(1)' }], ['set_code', { frame: 'One', code: 'draw([3, 1])' }]])('does not go on in a new conversation that begins during %s', async (name, input) => {
    let end = (_: ReturnType<typeof done>) => {}
    python.runPython.mockImplementation(() => new Promise(resolve => { end = resolve }))
    python.stopPython.mockImplementation(() => end({ type: 'stopped', reason: 'user', message: 'Stopped' } as never))
    const questions = answers(use([name, input]), say('Too late.'))
    const first = ask('Slow')
    await vi.waitFor(() => expect(python.runPython).toHaveBeenCalled())
    newConversation()
    await first
    python.stopPython.mockReset()
    expect(questions).toHaveLength(1)
    expect(now()).toMatchObject({ entries: [], status: 'idle', proposal: null })
  })

  it('does not ask another board what was meant for this one', () => {
    wish('explain', frameNow('aaaaaaaa-one')!)
    useWish.setState({ draft: 'Half of a quest' })
    // A copy goes on with it
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, id: 'copy' } } }))
    expect(useWish.getState().question).toContain('One')
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, id: 'other-board', frames: [] } } }))
    expect(useWish.getState()).toEqual({ question: null, draft: '' })
  })

  it('ends with the board', async () => {
    const waits = ({ signal }: Question) => new Promise<Answer>((_, reject) => { signal.addEventListener('abort', () => reject(new ProviderProblem('stopped'))) })
    answers(waits)
    const first = ask('Slow')
    await vi.waitFor(() => expect(now().status).toBe('thinking'))
    startWith(frameOf('other'))
    useApp.setState(({ history }) => ({ history: { ...history, board: { ...history.board, id: 'other-board', frames: [] } } }))
    await first
    expect(now()).toMatchObject({ entries: [], status: 'idle', proposal: null })
    expect(frameNow('aaaaaaaa-one')).toBeUndefined()
  })
})
