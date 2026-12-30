import { MathfieldElement } from 'mathlive'
import 'mathlive/fonts.css'
import { useEffect, useEffectEvent, useRef } from 'react'
import { latexOfRow, readLatex } from '../core/formula/latex'
import { treeOf, type Row } from '../core/formula/row'
import type { Tree } from '../core/formula/tree'
import { sizeOf } from './desk'
import type { Input } from './tasks'

/** The formula field of MathLive with its usual settings, to compare our cursor with it. */

// Its fonts come with our own files, and it makes no sounds
MathfieldElement.fontsDirectory = null
MathfieldElement.soundsDirectory = null

/** The few commands that only MathLive writes. */
const plain = (latex: string) => latex.replace(/\\differentialD\s*/g, '\\mathrm{d}').replace(/\\exponentialE/g, 'e').replace(/\\placeholder(\[[^\]]*\])?\{[^{}]*\}/g, '\\square')

interface MathLiveFieldProps {
  start: Row
  onChange: (tree: Tree, wrong: number) => void
  onInput: (input: Input) => void
  /** It takes a moment before it hears the keys, and that is not the time of the user. */
  onReady: () => void
}

export default function MathLiveField({ start, onChange, onInput, onReady }: MathLiveFieldProps) {
  const place = useRef<HTMLDivElement>(null)
  const changed = useEffectEvent(onChange)
  const used = useEffectEvent(onInput)
  const isReady = useEffectEvent(() => {
    place.current!.dataset.ready = ''
    onReady()
  })
  useEffect(() => {
    const field = new MathfieldElement()
    field.value = start.length > 0 ? latexOfRow(start) : ''
    field.className = 'trial-mathlive'
    field.setAttribute('aria-label', 'Formula')
    let wrong = 0
    let size = sizeOf(start)
    const onChanged = (event: Event) => {
      const kind = (event as InputEvent).inputType ?? ''
      // As in our own field: a deletion counts when something is gone, and an undo always
      const row = readLatex(plain(field.value))
      // Its text gets longer when an exponent is emptied, so the signs are counted
      const now = 'problem' in row ? size - 1 : sizeOf(row)
      if (kind === 'historyUndo' || (kind.startsWith('delete') && now < size)) wrong++
      size = now
      if (!('problem' in row)) changed(treeOf(row).tree, wrong)
    }
    const onKey = () => used('keyboard')
    const onPointer = ({ pointerType }: PointerEvent) => used(pointerType === 'touch' || pointerType === 'pen' ? pointerType : 'mouse')
    field.addEventListener('input', onChanged)
    field.addEventListener('keydown', onKey, { capture: true })
    field.addEventListener('pointerdown', onPointer, { capture: true })
    let frame = 0
    // It hears the keys as soon as a field inside of it has the focus, which is a little later than its own word for it
    const look = () => {
      if (field.shadowRoot?.activeElement) isReady()
      else frame = requestAnimationFrame(look)
    }
    field.addEventListener('mount', () => {
      field.focus()
      look()
    }, { once: true })
    place.current!.replaceChildren(field)
    return () => {
      cancelAnimationFrame(frame)
      field.remove()
    }
  }, [start])
  return <div ref={place} data-testid="mathlive" className="flex-1 min-h-[26rem] flex items-center p-6 rounded-3xl bg-panel shadow-(--float)" />
}
