import { useId, useState } from 'react'

/** A text to take away, with its button. */
export default function Copied({ label, text }: { label: string; text: string }) {
  const id = useId()
  const [said, setSaid] = useState('')
  const copy = () => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Select the text and copy it'))
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex gap-2.5 mt-1">
        <input id={id} readOnly value={text} onFocus={({ target }) => target.select()} className="field flex-1 min-w-0 font-mono text-sm!" />
        <button className="key" onClick={() => void copy()} aria-label={`Copy: ${label}`}>Copy</button>
      </div>
      <p role="status" className="text-xs text-text-secondary">{said}</p>
    </div>
  )
}
