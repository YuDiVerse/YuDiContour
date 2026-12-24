import { newParameter } from '../core/board/create'
import type { Frame, Parameter } from '../core/board/schema'
import { dispatch } from '../store/actions'
import { Slider } from './fields'

/** t1, t2 and so on: one more than the largest number that is used. */
function nextName(parameters: readonly Parameter[]): string {
  const numbers = parameters.map(({ name }) => Number(/^t(\d+)$/.exec(name)?.[1] ?? 0))
  return `t${Math.max(0, ...numbers) + 1}`
}

export default function ParameterSliders({ frame: { id, parameters } }: { frame: Frame }) {
  const change = (next: Parameter[]) => dispatch({ type: 'setParameters', id, parameters: next })
  return (
    <div className="pt-4 border-t border-border">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-text-primary">Parameter Sliders</h3>
        <button
          onClick={() => change([...parameters, newParameter(nextName(parameters), 0)])}
          className="px-3 py-1.5 bg-primary hover:bg-primary/90 text-white rounded-sm text-xs font-medium transition-colors focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-bg-primary"
        >
          + Add
        </button>
      </div>

      {parameters.length === 0 ? (
        <p className="text-xs text-text-secondary italic">No parameters. Click "+ Add" to create one.</p>
      ) : (
        <div className="space-y-3">
          {parameters.map(({ name, value }) => (
            <div key={name} className="flex items-center gap-2">
              <div className="flex-1">
                <Slider
                  label={name}
                  name={name}
                  value={value}
                  min={parameters.find(one => one.name === name)!.min}
                  max={parameters.find(one => one.name === name)!.max}
                  onChange={next => change(parameters.map(one => (one.name === name ? { ...one, value: next } : one)))}
                />
              </div>
              <button
                onClick={() => change(parameters.filter(one => one.name !== name))}
                className="px-2 py-1 text-xs text-text-secondary hover:text-error hover:bg-error/10 border border-border hover:border-error/50 rounded-sm transition-colors focus:outline-hidden focus:ring-2 focus:ring-error focus:ring-offset-2 focus:ring-offset-bg-primary"
                title={`Remove ${name}`}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
