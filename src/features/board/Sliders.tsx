import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { newId } from '../../core/board/create'
import { anotherOnStep, isSeed, onStep } from '../../core/board/inputs'
import { freeSliders } from '../../core/board/lesson'
import type { Frame, Parameter } from '../../core/board/schema'
import { nameOfFrame } from '../../core/code/describe'
import { dispatch, select } from '../../store/actions'
import { useMoving } from '../../store/moving'
import { wantsStillness } from '../../store/preferences'
import { currentBoard, findFrame, useApp, type AppState } from '../../store/state'
import { openPanel, useUi } from '../../store/ui'
import Icon from '../../ui/Icon'
import Slider from '../../ui/Slider'
import { sweep } from './sweep'

/** Changes soon after each other are one step of undo. */
const JOIN_MS = 1000
let last = { slider: '', time: 0, gesture: '' }

const change = (frameId: string, name: string, value: number, gesture?: string) => {
  const { lesson, frames } = currentBoard()
  const slider = `${frameId} ${name}`
  const time = performance.now()
  if (last.slider !== slider || time - last.time > JOIN_MS) last = { slider, time, gesture: newId() }
  last.time = time
  // In a lesson the sliders with the same name are one
  const others = lesson ? frames.filter(frame => frame.id !== frameId && frame.parameters.some(one => one.name === name)).map(({ id }) => id) : []
  for (const id of [frameId, ...others]) {
    const frame = findFrame(useApp.getState(), id)
    if (!frame) continue
    dispatch({ type: 'setParameters', id, parameters: frame.parameters.map(one => (one.name === name ? { ...one, value } : one)) }, gesture ?? (others.length > 0 ? last.gesture : undefined))
  }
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
  const hasPanel = useUi(state => state.hasPanel)
  const { name, min, max, step } = slider
  // The pointer can move it in the picture too
  const value = useMoving(({ sliders }) => (sliders?.frameId === frame.id ? sliders.values[name] : undefined)) ?? slider.value
  usePlaying(frame.id, name, isPlaying)
  return (
    <div role="group" aria-label={`Slider ${name}`} className="flex items-center gap-1 min-w-0">
      {isSeed(slider) ? (
        <button className="key key-flat key-icon -ml-2.5" onClick={() => change(frame.id, name, anotherOnStep(slider, Math.random()))} aria-label="New sample" title="New sample: other random numbers">
          <Icon name="dice" className="w-4.5 h-4.5" />
        </button>
      ) : (
        <button className="key key-flat key-icon -ml-2.5" aria-pressed={isPlaying} onClick={() => setIsPlaying(!isPlaying)} aria-label={isPlaying ? `Stop ${name}` : `Play ${name}`} title={isPlaying ? 'Stop' : 'Move it by itself'}>
          <Icon name={isPlaying ? 'pause' : 'run'} className="w-4 h-4" />
        </button>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          {!hasPanel ? <span className="min-h-6 truncate font-medium">{name}</span> : (
            <button
              className="min-h-6 min-w-11 text-left truncate font-medium hover:underline underline-offset-3"
              title="Change the name and the range"
              onClick={() => { select(frame.id); openPanel('properties') }}
            >
              {name}
            </button>
          )}
          <output className="shrink-0 font-mono text-sm">{valueText({ value, step })}</output>
        </div>
        <Slider
          className="-mt-0.5 pointer-coarse:-my-2" aria-label={name} min={min} max={max} step={step} value={value}
          onPointerDown={() => setIsPlaying(false)}
          onChange={next => { setIsPlaying(false); change(frame.id, name, next) }}
        />
      </div>
    </div>
  )
}

/** The frames whose sliders are shown. One that fills the board has the board for itself. */
const withSliders = ({ history: { board: { frames, lesson } }, maximized }: AppState) => {
  const seen = maximized ? frames.filter(({ id }) => id === maximized.id) : frames
  return seen.filter(frame => freeSliders(lesson, seen, frame).length > 0)
}

export const useHasSliders = () => useApp(state => withSliders(state).length > 0)

/** The sliders of all frames, beside the board, so that they never cover a picture. */
export default function Sliders() {
  const shown = useApp(useShallow(withSliders))
  const lesson = useApp(state => state.history.board.lesson)
  const hasCodeButton = useUi(state => !state.isPanelOpen && state.hasPanel)
  if (shown.length === 0) return null
  return (
    <section aria-label="Sliders" data-single={shown.length === 1 || undefined} className="board-sliders px-5 pt-4 pb-3 space-y-4 short:px-4 short:pt-2 short:pb-1">
      {shown.map((frame, index) => (
        <div key={frame.id}>
          <div className="slider-head flex items-center gap-2 mb-1">
            <h2 className="flex-1 min-w-0 truncate py-0.5 text-xl short:text-lg">{nameOfFrame(frame)}</h2>
            {hasCodeButton && index === 0 && <button className="key min-h-9! short:min-h-8!" onClick={() => { select(frame.id); openPanel('code') }}><Icon name="code" className="w-4 h-4" />Python</button>}
          </div>
          <div className="grid gap-x-6 gap-y-1 grid-cols-[repeat(auto-fit,minmax(min(13rem,100%),1fr))]">
            {/* The next step of a lesson stops a slider that plays */}
            {freeSliders(lesson, shown, frame).map(slider => <SliderRow key={`${slider.name} ${lesson?.at}`} frame={frame} slider={slider} />)}
          </div>
        </div>
      ))}
    </section>
  )
}
