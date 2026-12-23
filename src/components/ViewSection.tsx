import { useSyncExternalStore } from 'react'
import type { Frame } from '../core/board/schema'
import type { UpAxis } from '../core/board/space'
import { findFrame, useApp } from '../store/state'
import { setFrameView } from '../store/actions'
import { cameraFrameOf, fitCamera, lookFrom, resetCamera, setCamera } from '../store/cameras'
import { chooseUpAxis, onUpAxisChange, upAxis } from '../store/upAxis'

const BUTTON = 'flex-1 px-3 py-2 text-sm bg-bg-primary text-text-primary hover:bg-hover border border-border rounded-sm transition-colors'

/** How the user looks at a frame. */
export default function ViewSection({ frame: { id, mode } }: { frame: Pick<Frame, 'id' | 'mode'> }) {
  return (
    <div className="pt-4 border-t border-border">
      <h3 className="text-sm font-medium text-text-secondary mb-2">View</h3>
      {mode === '3d' ? <View3D id={id} /> : <View2D id={id} />}
    </div>
  )
}

function View2D({ id }: { id: string }) {
  // The view that is on the screen, when the user presses the button
  const change = (next: { x?: number; y?: number; zoom?: number } | 'usual zoom') => {
    const state = useApp.getState()
    const isMaximized = state.maximized?.id === id
    const view = isMaximized ? state.maximized!.view : findFrame(state, id)!.view
    setFrameView(id, { ...view, ...(next === 'usual zoom' ? { zoom: isMaximized ? 50 : 1 } : next) })
  }
  return (
    <div className="flex gap-2">
      <button onClick={() => change({ x: 0, y: 0 })} className={BUTTON}>Move to Origin</button>
      <button onClick={() => change('usual zoom')} className={BUTTON}>Reset Zoom</button>
    </div>
  )
}

interface ChoiceProps<T extends string> {
  label: string
  options: readonly { value: T; text: string }[]
  value: T
  onChange: (value: T) => void
}

function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="w-20 shrink-0 text-xs text-text-secondary">{label}</span>
      {options.map(option => (
        <button
          key={option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`flex-1 px-2 py-1 text-xs font-medium rounded-sm transition-colors ${
            value === option.value ? 'bg-primary text-white' : 'bg-bg-primary text-text-secondary hover:bg-bg-secondary'
          }`}
        >
          {option.text}
        </button>
      ))}
    </div>
  )
}

const UP_AXES = [{ value: 'z', text: 'z' }, { value: 'y', text: 'y' }] satisfies { value: UpAxis; text: string }[]
const PROJECTIONS = [{ value: 'perspective', text: 'Perspective' }, { value: 'parallel', text: 'Parallel' }] as const

function View3D({ id }: { id: string }) {
  const cameraId = useApp(state => cameraFrameOf(state, id)?.id ?? id)
  const isParallel = useApp(state => findFrame(state, cameraId)?.camera.isOrthographic === true)
  const up = useSyncExternalStore(onUpAxisChange, upAxis)
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button onClick={() => lookFrom(id, 'top')} className={BUTTON}>Top</button>
        <button onClick={() => lookFrom(id, 'front')} className={BUTTON}>Front</button>
        <button onClick={() => lookFrom(id, 'side')} className={BUTTON}>Side</button>
      </div>
      <div className="flex gap-2">
        <button onClick={() => fitCamera(id)} className={BUTTON} title="Show everything in this 3D frame">Fit</button>
        <button onClick={() => resetCamera(id)} className={BUTTON}>Reset View</button>
      </div>
      <Choice
        label="Projection"
        options={PROJECTIONS}
        value={isParallel ? 'parallel' : 'perspective'}
        onChange={value => setCamera(cameraId, { isOrthographic: value === 'parallel' ? true : undefined })}
      />
      <Choice label="Up axis" options={UP_AXES} value={up} onChange={chooseUpAxis} />
    </div>
  )
}
