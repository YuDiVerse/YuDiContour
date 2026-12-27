import { autocompletion, completeFromList, snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { globalCompletion, localCompletionSource } from '@codemirror/lang-python'
import { syntaxTree } from '@codemirror/language'
import { forEachDiagnostic, setDiagnostics, type Diagnostic } from '@codemirror/lint'
import { StateEffect, StateField, type EditorState, type Extension, type Text as Doc } from '@codemirror/state'
import { activateHover, closeHoverTooltips, EditorView, hoverTooltip, showPanel, showTooltip, tooltips, ViewPlugin, type Tooltip, type ViewUpdate } from '@codemirror/view'
import { activeArgument, callsAround, unitsOf, type Argument, type CallAround } from '../../../core/code/cursor'
import { DRAWING_FUNCTIONS } from '../../../core/code/drawing'
import { FORMULA_CONSTANTS, FORMULA_FUNCTIONS } from '../../../core/code/formula'
import { isOptional, signatureOf } from '../../../core/code/reference'
import { askAbout, askCall, askItem, askMistakes, askNames, isHelpReady, onHelpReady, wantHelp, type Description, type Kind, type Mark, type Mistakes } from '../../../runtime/help'
import type { KnownName } from '../../../runtime/protocol'

/**
 * Help while somebody writes Python: names, the arguments of a call, what a name means, and mistakes. The drawing functions
 * are described here. The rest comes from Python, which only reads the code. Without it, the editor does what it can alone.
 * Everything from there goes into the page as text.
 */

/** What the user waits for at most, when there is something else to show. Then the answer comes too late. */
const LATE_MS = 100
/** After the last letter, before the text is checked. Nobody wants to read about a line that is not finished. */
const CHECK_AFTER_MS = 700

const OWN: ReadonlyMap<string, Description> = new Map(DRAWING_FUNCTIONS.map(one => [one.name, {
  title: one.name, about: one.summary,
  arguments: one.arguments.map((argument): Argument => ({ name: argument.name, label: isOptional(argument) ? `${argument.name}=…` : argument.name, place: 'any', about: argument.text })),
}]))

function textElement(name: string, text: string, className = ''): HTMLElement {
  const element = document.createElement(name)
  element.textContent = text
  element.className = className
  return element
}

/** `plot(formula, x_min)`, with the argument that the user writes now. */
function signatureElement({ title, arguments: list }: Description, active = -1): HTMLElement {
  const element = textElement('p', title, 'cm-help-signature')
  if (!list) return element
  element.append('(')
  list.forEach(({ label }, index) => element.append(index > 0 ? ', ' : '', textElement('span', label, index === active ? 'cm-help-active' : '')))
  element.append(')')
  return element
}

function descriptionElement(description: Description): HTMLElement {
  const element = textElement('div', '', 'cm-help')
  element.append(signatureElement(description))
  if (description.about) element.append(textElement('p', description.about))
  return element
}

// Names

const drawing: Completion[] = DRAWING_FUNCTIONS.map(one => {
  const needed = one.arguments.filter(argument => !isOptional(argument)).map(({ name }) => `\${${name}}`)
  return snippetCompletion(`${one.name}(${needed.join(', ')})`, {
    label: one.name, detail: signatureOf(one).slice(one.name.length), type: 'function', boost: 50, info: () => textElement('div', one.summary),
  })
})
const ofNumPy: readonly { name: string; type: Kind }[] = [
  ...[...FORMULA_FUNCTIONS].map(name => ({ name, type: 'function' as const })),
  ...[...FORMULA_CONSTANTS].filter(name => name !== 'tau').map(name => ({ name, type: 'value' as const })),
]
const maths: Completion[] = ofNumPy.map(({ name, type }) => ({ label: `np.${name}`, type, boost: -10 }))
const afterNp: Completion[] = ofNumPy.map(({ name, type }) => ({ label: name, type }))

const later = (milliseconds: number) => new Promise<null>(resolve => setTimeout(() => resolve(null), milliseconds))
const WORD = /[\p{L}\p{N}_]*$/u
/** The list stays while the user writes on. Names with `_` at the start are asked for apart. */
const STILL_RIGHT = { true: /^_[\p{L}\p{N}_]*$/u, false: /^(?!_)[\p{L}\p{N}_]*$/u }

/** What the editor knows alone: the drawing functions, the sliders and what is often used of NumPy. */
function ownNames(context: CompletionContext, sliders: readonly string[]): CompletionResult | null {
  const result = completeFromList([...sliders.map((label): Completion => ({ label, type: 'variable', detail: 'slider', boost: 60 })), ...drawing, ...maths])(context)
  return result as CompletionResult | null
}

/** Names of the code and of Python, without Python. */
async function plainNames(context: CompletionContext): Promise<CompletionResult | null> {
  const results = [await globalCompletion(context), localCompletionSource(context)].filter(one => one !== null)
  const options = new Map(results.flatMap(one => one.options).map(one => [one.label, one]))
  return results.length > 0 ? { from: results[0].from, options: [...options.values()] } : null
}

function completions(names: () => readonly KnownName[], sliders: () => readonly string[]) {
  const isInside = ({ state, pos }: CompletionContext, what: RegExp) => what.test(syntaxTree(state).resolveInner(pos, -1).name)

  function find(context: CompletionContext) {
    const line = context.state.doc.lineAt(context.pos)
    const before = line.text.slice(0, context.pos - line.from)
    const word = WORD.exec(before)![0]
    const start = before.slice(0, before.length - word.length)
    return {
      word, from: context.pos - word.length, isMember: start.endsWith('.'), isNp: /(^|[^\p{L}\p{N}_.])np\.$/u.test(start),
      // A number, or a new name, which nobody can know
      isNothing: /^\d/.test(word) || /(^|[^\p{L}\p{N}_])[\d_]+\.$/u.test(start) || /\b(def|class|as)\s+$/.test(start) || (word === '' && !context.explicit && !start.endsWith('.')),
    }
  }

  const own = (context: CompletionContext) => {
    const { isMember, isNothing } = find(context)
    return isMember || isNothing || isInside(context, /Comment/) ? null : ownNames(context, sliders())
  }

  async function fromPython(context: CompletionContext): Promise<CompletionResult | null> {
    const { word, from, isMember, isNp, isNothing } = find(context)
    if (isNothing || isInside(context, /String|Comment/)) return null
    const known = names()
    const isPrivate = word.startsWith('_')
    const without = async () => (isNp ? { from, options: afterNp } : isMember ? null : plainNames(context))
    if (!isHelpReady()) return without()
    const question = askNames({ code: context.state.doc.toString(), names: known }, from, isPrivate)
    // After a point there is nothing else to show, so it is worth to wait
    const answer = await (isMember && !isNp ? question : Promise.race([question, later(LATE_MS)]))
    if (context.aborted) return null
    if (!answer || answer.names.length === 0) return without()
    const skipped = new Set(isMember ? [] : [...sliders(), ...OWN.keys()])
    const snippets = isMember ? [] : (await plainNames(context))?.options.filter(one => typeof one.apply === 'function') ?? []
    for (const { label } of snippets) skipped.add(label)
    const options = answer.names.filter(([name]) => !skipped.has(name)).map(([label, type]): Completion => {
      const about = isMember ? undefined : known.find(one => one.name === label)?.about
      return {
        label, type, detail: about ?? (type === 'module' || type === 'class' ? type : undefined),
        // Only when somebody looks at this one. Python keeps the last list
        info: type === 'keyword' ? undefined : async () => {
          const description = await askItem(label)
          return description && (description.about || description.arguments) ? descriptionElement(description) : null
        },
      }
    })
    return { from, options: [...snippets, ...options], validFor: answer.isAll ? STILL_RIGHT[`${isPrivate}`] : undefined }
  }

  return autocompletion({ icons: false, override: [own, fromPython], activateOnTypingDelay: 10, updateSyncTime: LATE_MS + 20 })
}

// The arguments of a call

/** The call around the cursor, and what Python said about it. `description` is undefined until then. */
interface CallState {
  calls: readonly CallAround[]
  answer: { open: number; name: string; description?: Description | null } | null
  /** The user closed the help for this bracket. */
  closed: number | null
  isFocused: boolean
}

const answerCall = StateEffect.define<CallState['answer']>()
const closeCall = StateEffect.define<null>()
const setFocus = StateEffect.define<boolean>()

const callsIn = (state: EditorState) => (state.selection.main.empty ? callsAround(state.doc.toString(), state.selection.main.head) : [])

const callState = StateField.define<CallState>({
  create: state => ({ calls: callsIn(state), answer: null, closed: null, isFocused: false }),
  update(value, transaction) {
    let { calls, answer, closed, isFocused } = value
    if (transaction.docChanged || transaction.selection) {
      calls = callsIn(transaction.state)
      if (transaction.docChanged) {
        if (answer) answer = { ...answer, open: transaction.changes.mapPos(answer.open) }
        if (closed !== null) closed = transaction.changes.mapPos(closed)
      }
      const inner = calls.at(-1)
      if (answer && (inner?.open !== answer.open || inner.name !== answer.name)) answer = null
      if (closed !== null && inner?.open !== closed) closed = null
    }
    for (const effect of transaction.effects) {
      if (effect.is(answerCall)) answer = effect.value
      else if (effect.is(closeCall)) closed = calls.at(-1)?.open ?? null
      else if (effect.is(setFocus)) isFocused = effect.value
    }
    const isSame = calls === value.calls && answer === value.answer && closed === value.closed && isFocused === value.isFocused
    return isSame ? value : { calls, answer, closed, isFocused }
  },
})

/** What to show: the innermost call, or the drawing function around it when nobody knows that one. */
function shownCall(state: EditorState): { description: Description; active: number; open: number } | null {
  const { calls, answer, closed, isFocused } = state.field(callState)
  const inner = calls.at(-1)
  if (!inner || !isFocused || closed === inner.open) return null
  if (!OWN.has(inner.name) && answer?.description === undefined && isHelpReady()) return null
  const call = answer?.description ? inner : calls.filter(({ name }) => OWN.has(name)).at(-1)
  const description = answer?.description ?? (call && OWN.get(call.name))
  return call && description ? { description, open: call.open, active: description.arguments ? activeArgument(description.arguments, call.argument) : -1 } : null
}

function fillCall(element: HTMLElement, state: EditorState, isOneLine: boolean) {
  const shown = shownCall(state)
  if (!shown) return
  const { description, active } = shown
  const argument = description.arguments?.[active]
  const about = textElement('p', argument?.about || (argument ? '' : description.about), 'cm-help-about')
  if (isOneLine) {
    // One line above the keyboard has no room for all of them
    const signature = textElement('p', description.title, 'cm-help-signature')
    if (argument) signature.append('(… ', textElement('span', argument.label, 'cm-help-active'), ' …)')
    element.replaceChildren(argument ? signature : signatureElement(description), about)
    return
  }
  if (argument?.about) about.prepend(textElement('b', `${argument.name}: `))
  element.replaceChildren(signatureElement(description, active), ...(about.textContent ? [about] : []))
}

/** The help follows the argument without a new element, so that it does not flicker. */
function createCall(view: EditorView, isOneLine: boolean) {
  const dom = textElement('div', '', isOneLine ? 'cm-help cm-help-line' : 'cm-help cm-help-call')
  fillCall(dom, view.state, isOneLine)
  return { dom, update: ({ state, startState }: ViewUpdate) => { if (state.field(callState) !== startState.field(callState)) fillCall(dom, state, isOneLine) } }
}
const createTooltip = (view: EditorView) => createCall(view, false)
const createLine = (view: EditorView) => createCall(view, true)

const askForCalls = (names: () => readonly KnownName[]) => ViewPlugin.fromClass(class {
  view: EditorView
  forget: () => void
  constructor(view: EditorView) {
    this.view = view
    this.forget = onHelpReady(() => this.ask())
  }

  update({ docChanged, selectionSet, focusChanged, view, state }: ViewUpdate) {
    // Changes of the state are not allowed during an update
    if (focusChanged) queueMicrotask(() => { if (state.field(callState).isFocused !== view.hasFocus) view.dispatch({ effects: setFocus.of(view.hasFocus) }) })
    if (docChanged || selectionSet || focusChanged) this.ask()
  }

  ask() {
    const { state } = this.view
    const { calls, answer } = state.field(callState)
    const inner = calls.at(-1)
    if (!inner || OWN.has(inner.name) || answer || !isHelpReady()) return
    const { open, name } = inner
    queueMicrotask(() => {
      if (this.view.state !== state) return
      this.view.dispatch({ effects: answerCall.of({ open, name }) })
      void askCall({ code: state.doc.toString(), names: names() }, open).then(description => {
        const now = this.view.state.field(callState, false)
        // The user writes on, and the answer is still right for the same bracket
        if (now?.answer?.name === name && now.answer.description === undefined) this.view.dispatch({ effects: answerCall.of({ ...now.answer, description }) })
      })
    })
  }

  destroy() { this.forget() }
})

function callHelp(names: () => readonly KnownName[], isOneLine: boolean): Extension {
  const shown = isOneLine
    ? showPanel.compute([callState], state => (shownCall(state) ? createLine : null))
    : showTooltip.compute([callState], (state): Tooltip | null => {
      const call = shownCall(state)
      return call && { pos: call.open, above: true, create: createTooltip }
    })
  return [callState, askForCalls(names), shown]
}

// What a name means

/** The whole name around a place, such as `np.linalg` when it is on `linalg`. */
function nameAt(state: EditorState, place: number): { from: number; to: number; name: string; isMember: boolean } | null {
  if (/String|Comment/.test(syntaxTree(state).resolveInner(place, 0).name)) return null
  const word = state.wordAt(place)
  if (!word) return null
  const name = state.sliceDoc(word.from, word.to)
  return /^\d/.test(name) ? null : { from: word.from, to: word.to, name, isMember: state.sliceDoc(word.from - 1, word.from) === '.' }
}

async function meaningAt(state: EditorState, place: number, names: () => readonly KnownName[]) {
  const word = nameAt(state, place)
  if (!word) return null
  const own = word.isMember ? undefined : OWN.get(word.name)
  if (own) return { ...word, description: own }
  const known = names()
  const plain = word.isMember ? undefined : known.find(one => one.name === word.name)
  const description = await askAbout({ code: state.doc.toString(), names: known }, word.to) ?? (plain ? { title: plain.name, arguments: null, about: plain.about } : null)
  return description && { ...word, description }
}

type Meaning = Awaited<ReturnType<typeof meaningAt>>
const meaningTooltip = (found: NonNullable<Meaning>): Tooltip => ({ pos: found.from, end: found.to, above: true, create: () => ({ dom: descriptionElement(found.description) }) })

function meanings(names: () => readonly KnownName[]) {
  /** What the key has found. */
  let found: Meaning = null
  const hover = hoverTooltip((view, place) => {
    if (found) return meaningTooltip(found)
    const { state } = view
    return meaningAt(state, place, names).then(one => (one && view.state.doc === state.doc ? meaningTooltip(one) : null))
  })
  return {
    hover,
    /** The same with a key, and said aloud. */
    show(view: EditorView): boolean {
      const { state } = view
      const place = state.selection.main.head
      if (!nameAt(state, place)) return true
      void meaningAt(state, place, names).then(one => {
        if (!view.dom.isConnected || view.state.doc !== state.doc || view.state.selection.main.head !== place) return
        // Only now, because every change of the editor cancels a tooltip that still waits for its text
        found = one
        if (found) activateHover(view, place, 1, { tooltip: hover, until: transaction => transaction.docChanged || transaction.selection !== undefined })
        found = null
        const { title, arguments: list, about } = one?.description ?? { title: 'Nothing is known about this name', arguments: null, about: '' }
        view.dispatch({ effects: EditorView.announce.of(`${title}${list ? `(${list.map(({ label }) => label).join(', ')})` : ''}. ${about}`) })
      })
      return true
    },
  }
}

// Mistakes

const isSyntax = (message: string) => /^(Syntax|Indentation|Tab)Error/.test(message)

function placed(doc: Doc, { line, from, to, text }: Mark, severity: Diagnostic['severity']): Diagnostic[] {
  if (line < 1 || line > doc.lines) return []
  const place = doc.line(line)
  const start = Math.min(place.from + unitsOf(place.text, from), place.to)
  // Python can say that the mistake is after the last letter
  const isWhole = severity === 'error' && start >= place.to
  return [{ from: isWhole ? place.from + /^\s*/.exec(place.text)![0].length : start, to: Math.max(start, Math.min(place.from + unitsOf(place.text, to), place.to), isWhole ? place.to : 0), severity, message: text, source: 'check' }]
}

/** The marks of the last run or of the last check are replaced, and the others stay. */
export function mark(view: EditorView, source: 'run' | 'check', diagnostics: readonly Diagnostic[]): void {
  const others: Diagnostic[] = []
  forEachDiagnostic(view.state, (one, from, to) => {
    // The check knows the newer text, so it also says whether this mistake is still there
    if (one.source !== source && !(source === 'check' && isSyntax(one.message))) others.push({ ...one, from, to })
  })
  if (others.length === 0 && diagnostics.length === 0) {
    let isMarked = false
    forEachDiagnostic(view.state, () => { isMarked = true })
    if (!isMarked) return
  }
  view.dispatch(setDiagnostics(view.state, [...others, ...diagnostics.map(one => ({ ...one, source }))]))
}

/** `given`: not what the last run has left, because the next run begins without it. */
const checks = (given: () => readonly KnownName[]) => ViewPlugin.fromClass(class {
  view: EditorView
  timer: ReturnType<typeof setTimeout> | undefined
  forget: () => void
  constructor(view: EditorView) {
    this.view = view
    this.forget = onHelpReady(() => this.soon())
  }

  update({ docChanged }: ViewUpdate) { if (docChanged) this.soon() }

  soon() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.check(), CHECK_AFTER_MS)
  }

  async check() {
    const { doc } = this.view.state
    const found: Mistakes | null = await askMistakes({ code: doc.toString(), names: given() })
    if (!found || !this.view.state.doc.eq(doc)) return
    mark(this.view, 'check', [...(found.problem ? placed(doc, found.problem, 'error') : []), ...found.unknown.flatMap(one => placed(doc, one, 'hint'))])
  }

  destroy() {
    clearTimeout(this.timer)
    this.forget()
  }
})

const look = EditorView.theme({
  '.cm-help': { padding: '8px 10px', maxWidth: 'min(26rem, 90vw)', maxHeight: '14rem', overflowY: 'auto', fontFamily: 'var(--font-sans)', fontSize: '0.8125rem', lineHeight: '1.45' },
  '.cm-help > p + p': { marginTop: '4px' },
  '.cm-help-signature': { fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' },
  '.cm-help-active': { fontWeight: '700', color: 'var(--color-link)', textDecoration: 'underline', textUnderlineOffset: '4px' },
  '.cm-completionInfo .cm-help': { padding: '0' },
  '.cm-help-line': { display: 'flex', alignItems: 'baseline', gap: '0.75rem', maxWidth: '100%', padding: '4px 10px', overflow: 'hidden', whiteSpace: 'nowrap' },
  '.cm-help-line > p': { margin: '0', overflow: 'hidden', textOverflow: 'ellipsis' },
  '.cm-help-line > .cm-help-signature': { flex: 'none', maxWidth: '70%' },
  '.cm-panels-bottom': { borderRadius: '0', borderWidth: '1px 0 0' },
  '.cm-lintRange-hint': { backgroundImage: 'none', textDecoration: 'underline dotted var(--color-warning) 2px', textUnderlineOffset: '3px' },
  '.cm-diagnostic-hint': { borderLeft: '4px solid var(--color-warning)' },
})

/** Run is above the editor, and help for the first lines must not cover it. Then it goes below its line. */
const belowRun = tooltips({
  tooltipSpace: ({ dom }) => {
    const { clientWidth: right, clientHeight: bottom } = document.documentElement
    return { top: Math.max(0, dom.getBoundingClientRect().top), left: 0, right, bottom }
  },
})

/** Above a keyboard, the text beside the list would cover the code. The arguments have their line. */
const noRoom = EditorView.theme({ '.cm-tooltip.cm-completionInfo': { display: 'none' } })

interface Sources { names(): readonly KnownName[]; /** Those without a run. */ given(): readonly KnownName[]; sliders(): readonly string[]; /** Fingers, and so little room. */ isTouch: boolean }

export function pythonHelp({ names, given, sliders, isTouch }: Sources) {
  const { hover, show } = meanings(names)
  return {
    extension: [
      completions(names, sliders), callHelp(names, isTouch), hover, checks(given), look, belowRun, ...(isTouch ? [noRoom] : []), EditorView.domEventHandlers({ focus: () => { wantHelp() } }),
    ] satisfies Extension,
    showMeaning: show,
    /** For Escape. Gives false, because Escape has more to do. */
    close(view: EditorView): false {
      if (shownCall(view.state)) view.dispatch({ effects: closeCall.of(null) })
      view.dispatch({ effects: closeHoverTooltips })
      return false
    },
  }
}
