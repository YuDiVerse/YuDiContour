import { useId, useState, type ReactNode } from 'react'

interface NumberFieldProps {
  /** What the user sees. `name` is for screen readers, when the label alone is not clear. */
  label: ReactNode
  name?: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
}

/** Keeps what the user types, also while it is not a number yet, and follows the value when it changes. */
export function NumberField({ label, name, value, onChange, min = -Infinity, max = Infinity }: NumberFieldProps) {
  const [text, setText] = useState(String(value))
  const [last, setLast] = useState(value)
  const problemId = useId()
  if (last !== value) {
    setLast(value)
    if (Number(text) !== value || !text) setText(String(value))
  }
  const typed = text.trim() === '' ? NaN : Number(text.replace(',', '.'))
  const problem = !Number.isFinite(typed) ? 'Enter a number' : typed < min ? `At least ${min}` : typed > max ? `At most ${max}` : null
  return (
    <label className="block text-xs text-text-secondary min-w-0">
      {label}
      <input
        inputMode="decimal"
        aria-label={name}
        aria-invalid={problem !== null}
        aria-describedby={problem ? problemId : undefined}
        value={text}
        onChange={({ target }) => {
          setText(target.value)
          const next = target.value.trim() === '' ? NaN : Number(target.value.replace(',', '.'))
          if (Number.isFinite(next) && next >= min && next <= max) onChange(next)
        }}
        onBlur={() => setText(String(value))}
        className="field mt-1 font-mono"
      />
      {problem && <span id={problemId} role="alert" className="block mt-0.5 text-error">{problem}</span>}
    </label>
  )
}

interface CheckboxProps {
  label: string
  /** What it does, below the label. */
  help?: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

export function Checkbox({ label, help, isOn, onChange }: CheckboxProps) {
  const id = useId()
  return (
    <div>
      <label className="flex items-center gap-2.5 min-h-7 cursor-pointer font-medium text-sm">
        <input type="checkbox" checked={isOn} aria-describedby={help ? id : undefined} onChange={({ target }) => onChange(target.checked)} className="w-5 h-5 shrink-0" />
        {label}
      </label>
      {help && <p id={id} className="ml-7.5 text-xs text-text-secondary">{help}</p>}
    </div>
  )
}

interface ChoiceProps<T extends string> {
  label: string
  options: readonly { value: T; text: string; isDisabled?: boolean }[]
  value: T
  onChange: (value: T) => void
  /** The label is only for screen readers. */
  isLabelHidden?: boolean
}

/** A few options, of which one is always chosen. */
export function Choice<T extends string>({ label, options, value, onChange, isLabelHidden }: ChoiceProps<T>) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className={isLabelHidden ? 'sr-only' : 'mb-1 text-sm font-medium'}>{label}</legend>
      <div className="flex p-1 gap-0.5 rounded-[14px] bg-raised">
        {options.map(option => (
          <label
            key={option.value}
            className={`relative flex-1 flex items-center justify-center min-h-7 pointer-coarse:min-h-9 px-2 rounded-[10px] text-sm font-medium text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-focus ${
              option.isDisabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${value === option.value ? 'bg-(--solid) text-(--on-solid)' : 'text-text-secondary hover:text-text-primary'}`}
          >
            <input
              type="radio"
              name={name}
              checked={value === option.value}
              disabled={option.isDisabled}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 opacity-0 cursor-[inherit]"
            />
            {option.text}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
