import { useEffect, useState } from 'react'
import { newId } from '../../core/board/create'
import type { Frame, Parameter } from '../../core/board/schema'
import { nameOfFrame } from '../../core/code/describe'
import { dispatch, select } from '../../store/actions'
import { wantsStillness } from '../../store/preferences'
import { findFrame, useApp } from '../../store/state'
import { openPanel } from '../../store/ui'
import Icon from '../../ui/Icon'
import { onStep, sweep } from './sweep'

const change = (frameId: string, name: string, value: number, gesture?: string) => {
  const frame = findFrame(useApp.getState(), frameId)
  if (!frame) return
  dispatch({ type: 'setParameters', id: frameId, parameters: frame.parameters.map(one => (one.name === name ? { ...one, value } : one)) }, gesture)
}

/** With reduced motion the picture still changes, but one step each second. */
const STILL_MS = 1000

function usePlaying(frameId: string, name: string, isPlaying: boolean) {
  useEffect(() => {
    if (!isPlaying) return
    const now = () => findFrame(useApp.getState(), frameId)?.parameters.find(one => one.name === name)
    // One undo takes back all that it moved
    const play = newId()
    let direction: 1 | -1 = 1
    const advance = (ms: number) => {
      const slider = now()
      if (!slider) return
      const next = sweep(slider, position, direction, ms)
      direction = next.direction
      position = next.position
      const value = onStep(slider, position)
      if (value !== slider.value) change(frameId, name, value, play)
    }
    // Between two steps, so that a slow slider moves too
    let position = now()?.value ?? 0
    if (wantsStillness()) {
      const timer = setInterval(() => advance(STILL_MS), STILL_MS)
      return () => clearInterval(timer)
    }
    let last = performance.now()
    let request = requestAnimationFrame(function step(time) {
      advance(Math.min(100, time - last))
      last = time
      request = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(request)
  }, [frameId, name, isPlaying])
}

/** With as many digits as the step has. */
export const valueText = ({ value, step }: Pick<Parameter, 'value' | 'step'>) =>
  String(Number(value.toFixed(Math.min(10, Math.max(0, Math.ceil(-Math.log10(step) - 1e-9) + 1)))))

function SliderRow({ frame, slider }: { frame: Frame; slider: Parameter }) {
  const [isPlaying, setIsPlaying] = useState(false)
  const { name, value, min, max, step } = slider
  usePlaying(frame.id, name, isPlaying)
  return (
    <div role="group" aria-label={`Slider ${name}`} className="flex items-center gap-1.5 min-w-0">
      <button className="key key-flat key-icon" aria-pressed={isPlaying} onClick={() => setIsPlaying(!isPlaying)} aria-label={isPlaying ? `Stop ${name}` : `Play ${name}`} title={isPlaying ? 'Stop' : 'Move it by itself'}>
        <Icon name={isPlaying ? 'pause' : 'run'} className="w-4 h-4" />
      </button>
      <button
        className="shrink-0 min-h-7 pointer-coarse:min-h-11 pointer-coarse:min-w-9 max-w-24 truncate font-mono text-sm font-semibold hover:underline"
        title="Change the name and the range"
        onClick={() => { select(frame.id); openPanel('properties') }}
      >
        {name}
      </button>
      <input
        type="range" className="slider" aria-label={name} min={min} max={max} step={step} value={value}
        onPointerDown={() => setIsPlaying(false)}
        onChange={({ target }) => { setIsPlaying(false); change(frame.id, name, Number(target.value)) }}
      />
      <output className="w-13 shrink-0 text-right font-mono text-sm">{valueText(slider)}</output>
    </div>
  )
}

/** The sliders of all frames, between the board and the tools, so that they never cover a picture. */
export default function Sliders() {
  const frames = useApp(state => state.history.board.frames)
  const maximizedId = useApp(state => state.maximized?.id ?? null)
  const shown = frames.filter(({ id, parameters }) => parameters.length > 0 && (maximizedId === null || id === maximizedId))
  if (shown.length === 0) return null
  return (
    <section aria-label="Sliders" className="px-3 py-1.5 border-t bg-panel max-h-[28vh] max-sm:max-h-[24vh] overflow-y-auto">
      {shown.map(frame => (
        <div key={frame.id} className="flex items-baseline gap-3 max-sm:block">
          {shown.length > 1 && <h3 className="w-28 shrink-0 text-xs text-text-secondary truncate max-sm:mt-1">{nameOfFrame(frame)}</h3>}
          <div className="flex-1 grid gap-x-6 grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
            {frame.parameters.map(slider => <SliderRow key={slider.name} frame={frame} slider={slider} />)}
          </div>
        </div>
      ))}
    </section>
  )
}
