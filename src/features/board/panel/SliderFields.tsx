import type { Parameter } from '../../../core/board/schema'
import { NumberField } from '../../../ui/fields'

interface SliderFieldsProps {
  slider: Parameter
  onChange: (slider: Parameter) => void
  /** The name of a slider that is there already changes at the end, because code uses it. */
  isNew?: boolean
}

export default function SliderFields({ slider, onChange, isNew }: SliderFieldsProps) {
  const { name, value, min, max, step } = slider
  /** The value stays inside of the range. */
  const set = (changes: Partial<Parameter>) => {
    const next = { ...slider, ...changes }
    onChange({ ...next, value: Math.min(next.max, Math.max(next.min, next.value)) })
  }
  return (
    <div className="space-y-3">
      {isNew && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-text-secondary">
            Name
            <input className="field mt-1 font-mono" value={name} maxLength={40} autoComplete="off" autoCapitalize="off" spellCheck={false} autoFocus onChange={({ target }) => set({ name: target.value.trim() })} />
          </label>
          <NumberField label="Value" value={value} onChange={next => onChange({ ...slider, value: next, min: Math.min(min, next), max: Math.max(max, next) })} />
        </div>
      )}
      <div className="grid grid-cols-3 gap-2">
        <NumberField label="From" name="Smallest value" value={min} max={max - Math.min(step, max - min) / 1e6} onChange={next => set({ min: next })} />
        <NumberField label="To" name="Largest value" value={max} onChange={next => { if (next > min) set({ max: next }) }} />
        <NumberField label="Step" value={step} min={1e-9} onChange={next => set({ step: next })} />
      </div>
    </div>
  )
}
