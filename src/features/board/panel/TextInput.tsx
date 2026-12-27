import { useEffect, useId, useRef } from 'react'
import { fits, TOUCH } from '../../../store/screen'

interface InputProps {
  label: string
  value: string
  problem?: string
  onChange: (value: string) => void
  isWide?: boolean
  isFirst?: boolean
  name?: string
  /** What an empty field means. */
  placeholder?: string
}

/** A form opens for typing. On a touch screen the keyboard would hide the picture. */
export function useFirstInput<T extends HTMLInputElement | HTMLTextAreaElement>(isFirst = false) {
  const input = useRef<T>(null)
  useEffect(() => {
    if (!isFirst || fits(TOUCH)) return
    input.current?.focus()
    input.current?.select()
  }, [isFirst])
  return input
}

/** One line for a number or a formula, with what is wrong with it. */
export default function TextInput({ label, name = label, value, problem, onChange, isWide, isFirst, placeholder }: InputProps) {
  const id = useId()
  const input = useFirstInput<HTMLInputElement>(isFirst)
  return (
    <div className="min-w-0">
      <label className={isWide ? 'flex items-center gap-2 font-mono font-semibold whitespace-nowrap' : 'flex items-center gap-1.5 text-sm font-mono text-text-secondary whitespace-nowrap'}>
        {label}
        <input
          ref={input} value={value} placeholder={placeholder} aria-label={name} aria-invalid={problem !== undefined} aria-describedby={problem ? id : undefined}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          onChange={({ target }) => onChange(target.value)}
          className={`field font-mono ${isWide ? 'text-base!' : ''}`}
        />
      </label>
      {problem && <p id={id} className="mt-1 text-xs text-error">{problem}</p>}
    </div>
  )
}
