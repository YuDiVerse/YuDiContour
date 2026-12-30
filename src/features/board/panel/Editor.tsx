import { closeBrackets, closeBracketsKeymap, insertBracket, closeCompletion, completionKeymap, completionStatus } from '@codemirror/autocomplete'
import { defaultKeymap, indentLess, indentMore, indentWithTab } from '@codemirror/commands'
import { python } from '@codemirror/lang-python'
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language'
import { lintGutter } from '@codemirror/lint'
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search'
import { Annotation, Compartment, EditorState, Prec, type Transaction } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { useEffect, useRef, type RefObject } from 'react'
import { callAt } from '../../../core/code/cursor'
import { DRAWING_FUNCTIONS } from '../../../core/code/drawing'
import type { DocumentedFunction } from '../../../core/code/reference'
import { fits, TOUCH } from '../../../store/screen'
import { makeRoomToWrite } from '../../../store/ui'
import Icon from '../../../ui/Icon'
import { givenNames, knownNames } from './knownNames'
import { mark, pythonHelp } from './pythonHelp'

export interface EditorProps {
  label: string
  /** The frame of the code. */
  id: string
  code: string
  onChange: (code: string) => void
  /** The names of the sliders, for the completion. */
  sliders: readonly string[]
  /** Where the last run failed. */
  error: { line: number; message: string } | null
  /** A new object each time that the cursor shall go there. */
  goTo: { line: number } | null
  /** Called when it is there. */
  onArrive: () => void
  /** The drawing function at the cursor. Its text comes from here, because the page starts without the texts of all functions. */
  onCall: (one: DocumentedFunction | null) => void
  onRun: () => void
  onUndo: () => void
  onRedo: () => void
  size: number
  /** Asked before the user changes something. When it says no, everything stays as it is. */
  mayChange: () => boolean
  isReadOnly: boolean
}

const FUNCTION_NAMES: ReadonlySet<string> = new Set(DRAWING_FUNCTIONS.map(({ name }) => name))

function functionAt(code: string, cursor: number): DocumentedFunction | null {
  const call = callAt(code, cursor, FUNCTION_NAMES)
  return DRAWING_FUNCTIONS.find(({ name }) => name === call?.name) ?? null
}

/** The change came from the app, so it does not go back there. */
const fromApp = Annotation.define<boolean>()

const colour = (name: string) => `var(--color-code-${name})`
const highlighting = HighlightStyle.define([
  { tag: tags.comment, color: colour('comment') },
  { tag: [tags.number, tags.bool, tags.null], color: colour('number') },
  { tag: [tags.string, tags.special(tags.string)], color: colour('string') },
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword], color: colour('keyword') },
  { tag: tags.operator, color: colour('operator') },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.function(tags.definition(tags.variableName))], color: colour('function') },
])

const theme = EditorView.theme({
  '&': { height: '100%', backgroundColor: 'var(--color-board)', color: colour('name') },
  '&.cm-focused': { outline: '2px solid var(--color-focus)', outlineOffset: '-2px' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--color-text-primary)', padding: '8px 0' },
  '.cm-cursor': { borderLeft: '2px solid var(--color-text-primary)' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--color-text-secondary)', border: 'none' },
  '.cm-gutter-lint': { width: '1em' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 6%, transparent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'color-mix(in srgb, var(--color-primary) 32%, transparent)' },
  '.cm-selectionMatch, .cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--color-warning) 30%, transparent)' },
  '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'color-mix(in srgb, var(--color-warning) 60%, transparent)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'transparent', outline: '1px solid var(--color-edge)' },
  '.cm-panels, .cm-tooltip': { backgroundColor: 'var(--color-panel)', color: 'var(--color-text-primary)', border: '1px solid var(--color-line)', borderRadius: '13px', overflow: 'hidden' },
  '.cm-tooltip': { boxShadow: '0 8px 24px rgb(0 0 0 / 0.35)' },
  // What the marked name means is beside the list, and a part of it
  '.cm-tooltip.cm-tooltip-autocomplete': { overflow: 'visible' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-mono)', maxHeight: '14em', borderRadius: '12px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '3px 8px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--color-primary)', color: 'var(--color-on-primary)' },
  '.cm-completionIcon': { display: 'none' },
  '.cm-tooltip.cm-completionInfo': { maxWidth: '20rem', padding: '8px 10px', fontFamily: 'var(--font-sans)' },
  '.cm-diagnostic-error': { borderLeft: '4px solid var(--color-error)' },
  '.cm-panel.cm-search': { padding: '6px', fontFamily: 'var(--font-sans)' },
  '.cm-panel.cm-search input, .cm-panel.cm-search button': { fontSize: '13px', minHeight: '28px' },
  '.cm-textfield': { backgroundColor: 'var(--color-board)', color: 'inherit', border: '1px solid var(--color-edge)', borderRadius: '8px' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--color-raised)', color: 'inherit', border: '1px solid var(--color-edge)', borderRadius: '8px' },
  '.cm-panel.cm-search [name=close]': { color: 'inherit', fontSize: '18px', minWidth: '28px' },
})

/** Without a `tabindex`, tools that check a page do not see that the keyboard reaches the code, and with it all that scrolls. */
const labelled = (text: string, isReadOnly: boolean) => EditorView.contentAttributes.of({ 'aria-label': text, tabindex: '0', 'aria-readonly': String(isReadOnly) })
const lookOf = (size: number) => EditorView.theme({ '.cm-scroller': { fontSize: `max(var(--least-text, 0px), ${size}px)` } })

/** The part between what both texts start and end with, so that undo moves the cursor to the change. */
function differenceOf(before: string, after: string) {
  let from = 0
  while (from < before.length && from < after.length && before[from] === after[from]) from++
  let [to, end] = [before.length, after.length]
  while (to > from && end > from && before[to - 1] === after[end - 1]) { to--; end-- }
  return { from, to, insert: after.slice(from, end) }
}

/** Python needs signs that are two or three taps away on the keyboard of a phone. */
const SIGNS = ['(', ')', '[', ']', '=', ',', "'", ':', '*', '+', '-', '/', '.', '_', '#'] as const

function TouchKeys({ editor, onUndo, onRedo }: { editor: RefObject<EditorView | null>; onUndo: () => void; onRedo: () => void }) {
  const write = (sign: string) => {
    const view = editor.current!
    // The same as typing it: an opening bracket brings the closing one, and a closing one steps over it
    view.dispatch(insertBracket(view.state, sign) ?? { ...view.state.replaceSelection(sign), userEvent: 'input.type' })
  }
  return (
    // Without the focus the keyboard would close
    <div role="toolbar" aria-label="Signs for Python" className="touch-keys" onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}>
      <button className="key" onClick={() => indentMore(editor.current!)} aria-label="Move the line to the right"><Icon name="next" className="w-4.5 h-4.5" /></button>
      <button className="key" onClick={() => indentLess(editor.current!)} aria-label="Move the line to the left"><Icon name="back" className="w-4.5 h-4.5" /></button>
      {SIGNS.map(sign => <button key={sign} className="key font-mono" onClick={() => write(sign)}>{sign}</button>)}
      <button className="key" onClick={onUndo} aria-label="Undo in the code"><Icon name="undo" className="w-4.5 h-4.5" /></button>
      <button className="key" onClick={onRedo} aria-label="Redo in the code"><Icon name="redo" className="w-4.5 h-4.5" /></button>
    </div>
  )
}

export default function Editor(props: EditorProps) {
  const { code, error, goTo, size, label, isReadOnly } = props
  const parent = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView>(null)
  const parts = useRef({ look: new Compartment(), label: new Compartment() })
  // The editor lives longer than one picture of React, and always calls the newest functions
  const latest = useRef(props)
  useEffect(() => { latest.current = props })

  useEffect(() => {
    const { look, label } = parts.current
    const { code, size, label: text, isReadOnly } = latest.current
    const isAllowed = (transaction: Transaction) => !transaction.docChanged || transaction.annotation(fromApp) === true || latest.current.mayChange()
    const call = (action: 'onRun' | 'onUndo' | 'onRedo') => () => { latest.current[action](); return true }
    const help = pythonHelp({
      names: () => knownNames(latest.current.id), given: () => givenNames(latest.current.id), sliders: () => latest.current.sliders, isTouch: fits(TOUCH),
    })
    const view = new EditorView({
      parent: parent.current!,
      state: EditorState.create({
        doc: code,
        extensions: [
          // Undo belongs to the whole board, so the editor has none of its own
          Prec.highest(keymap.of([
            { key: 'Mod-Enter', run: call('onRun') },
            { key: 'Mod-z', run: call('onUndo'), shift: call('onRedo'), preventDefault: true },
            { key: 'Mod-y', run: call('onRedo'), preventDefault: true },
            // A search for names that shows nothing yet must not take the key. After Escape, Tab leaves the editor
            { key: 'Mod-i', run: help.showMeaning, preventDefault: true },
            { key: 'Escape', run: view => help.close(view) || (completionStatus(view.state) === 'pending' && closeCompletion(view) && false) },
          ])),
          lineNumbers(), lintGutter(), highlightSpecialChars(), drawSelection(), indentOnInput(), bracketMatching(), closeBrackets(),
          highlightActiveLine(), highlightActiveLineGutter(), highlightSelectionMatches(), search({ top: true }), EditorView.lineWrapping,
          help.extension, python(), indentUnit.of('    '), syntaxHighlighting(highlighting), theme,
          look.of(lookOf(size)), label.of(labelled(text, isReadOnly)), EditorState.changeFilter.of(isAllowed),
          keymap.of([...closeBracketsKeymap, ...completionKeymap, ...searchKeymap, ...defaultKeymap, indentWithTab]),
          EditorView.updateListener.of(update => {
            if (update.docChanged && !update.transactions.some(one => one.annotation(fromApp))) latest.current.onChange(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) latest.current.onCall(functionAt(update.state.doc.toString(), update.state.selection.main.head))
          }),
        ],
      }),
    })
    editor.current = view
    return () => {
      view.destroy()
      editor.current = null
    }
  }, [])

  useEffect(() => {
    const view = editor.current!
    const now = view.state.doc.toString()
    if (now === code) return
    const changes = differenceOf(now, code)
    view.dispatch({ changes, selection: { anchor: changes.from + changes.insert.length }, annotations: fromApp.of(true), scrollIntoView: true })
  }, [code])

  useEffect(() => { editor.current!.dispatch({ effects: parts.current.look.reconfigure(lookOf(size)) }) }, [size])
  useEffect(() => { editor.current!.dispatch({ effects: parts.current.label.reconfigure(labelled(label, isReadOnly)) }) }, [label, isReadOnly])

  const [line, message] = [error?.line, error?.message]
  useEffect(() => {
    const { state } = editor.current!
    const place = line !== undefined && line >= 1 && line <= state.doc.lines ? state.doc.line(line) : null
    const from = place ? place.from + (/^\s*/.exec(place.text)?.[0].length ?? 0) : 0
    mark(editor.current!, 'run', place && message ? [{ from: Math.min(from, place.to), to: place.to, severity: 'error', message }] : [])
  }, [line, message])

  useEffect(() => {
    const view = editor.current!
    if (!goTo) return
    const place = view.state.doc.line(Math.min(view.state.doc.lines, Math.max(1, goTo.line)))
    view.dispatch({ selection: { anchor: place.to }, effects: EditorView.scrollIntoView(place.from, { y: 'center' }) })
    view.focus()
    latest.current.onArrive()
  }, [goTo])

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div ref={parent} className="flex-1 min-h-0 overflow-hidden" data-testid="editor" onFocus={makeRoomToWrite} />
      {fits(TOUCH) && <TouchKeys editor={editor} onUndo={props.onUndo} onRedo={props.onRedo} />}
    </div>
  )
}
