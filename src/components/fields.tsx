import { useId, useState } from 'react'

const INPUT = 'w-full px-2 py-1 bg-bg-primary border border-border rounded-sm text-text-primary text-sm focus:outline-hidden focus:ring-2 focus:ring-primary'

interface NumberFieldProps {
  label: string
  /** For screen readers, when the label alone is not clear */
  name: string
  value: number
  onChange: (value: number) => void
}

/** Keeps what the user types, also while it is not a number yet, and follows the value when it changes. */
export function NumberField({ label, name, value, onChange }: NumberFieldProps) {
  const [text, setText] = useState(String(value))
  const [last, setLast] = useState(value)
  if (last !== value) {
    setLast(value)
    if (Number(text) !== value || !text) setText(String(value))
  }
  const isNumber = text.trim() !== '' && Number.isFinite(Number(text))
  return (
    <div>
      <label className="block text-xs text-text-secondary mb-1">
        {label}
        <input
          type="number"
          step="any"
          aria-label={name}
          aria-invalid={!isNumber}
          value={text}
          onChange={({ target }) => {
            setText(target.value)
            if (target.value.trim() !== '' && Number.isFinite(Number(target.value))) onChange(Number(target.value))
          }}
          onBlur={() => setText(String(value))}
          className={`mt-1 ${INPUT}`}
        />
      </label>
      {!isNumber && <p role="alert" className="text-xs text-error">Enter a number</p>}
    </div>
  )
}

interface SliderProps {
  label: string
  name: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

export function Slider({ label, name, value, min, max, onChange }: SliderProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1 text-xs text-text-secondary">
        <span>{label}</span>
        <span>{value.toFixed(2)}</span>
      </div>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step="0.1"
        value={value}
        onChange={({ target }) => onChange(Number(target.value))}
        className="w-full h-2 bg-bg-primary rounded-lg appearance-none cursor-pointer accent-primary"
      />
    </div>
  )
}

interface CheckboxProps {
  label: string
  /** What it does, below the label */
  help: string
  isOn: boolean
  onChange: (isOn: boolean) => void
}

export function Checkbox({ label, help, isOn, onChange }: CheckboxProps) {
  const id = useId()
  return (
    <div>
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={isOn}
          aria-describedby={id}
          onChange={({ target }) => onChange(target.checked)}
          className="w-4 h-4 text-primary bg-bg-primary border-border rounded-sm focus:ring-primary focus:ring-2"
        />
        <span className="text-sm text-text-secondary">{label}</span>
      </label>
      <p id={id} className="text-xs text-text-secondary mt-1 ml-6">{help}</p>
    </div>
  )
}
