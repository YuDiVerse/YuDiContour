import { useEffect, useRef } from 'react'
import { readMarkup, type Piece } from '../../../core/text/markup'
import { formulaElement, loadFormulas } from '../../../render2d/formula'

/** What a model wrote. It can repeat what stands in the board of a stranger, so it only ever becomes text and formulas. */

function Formula({ text }: { text: string }) {
  const place = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let isOver = false
    loadFormulas().then(() => { if (!isOver) place.current?.replaceChildren(formulaElement(text)) }).catch(() => {
      // The text of the formula stays
    })
    return () => { isOver = true }
  }, [text])
  return <span className="inline-block max-w-full overflow-x-auto align-middle"><span ref={place}>{text}</span></span>
}

function Pieces({ pieces }: { pieces: readonly Piece[] }) {
  return pieces.map(({ type, text }, index) => {
    switch (type) {
      case 'bold': return <b key={index}>{text}</b>
      case 'code': return <code key={index} className="px-1 rounded-md bg-raised text-[0.9em] break-words">{text}</code>
      // A changed formula is another element, because React does not know what is inside
      case 'formula': return <Formula key={`${index} ${text}`} text={text} />
      default: return text
    }
  })
}

export default function AnswerText({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 text-[0.9375rem] leading-relaxed break-words">
      {readMarkup(text).map((block, index) => {
        if (block.type === 'code') return <pre key={index} tabIndex={0} className="p-3 rounded-xl bg-raised text-xs font-mono overflow-x-auto">{block.text}</pre>
        if (block.type === 'paragraph') return <p key={index}><Pieces pieces={block.pieces} /></p>
        const items = block.items.map((pieces, at) => <li key={at}><Pieces pieces={pieces} /></li>)
        return block.isNumbered ? <ol key={index} className="pl-5 space-y-1 list-decimal">{items}</ol> : <ul key={index} className="pl-5 space-y-1 list-disc">{items}</ul>
      })}
    </div>
  )
}
