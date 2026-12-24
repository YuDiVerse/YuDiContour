import { useState } from 'react'
import { newId, newParameter, nextFrameName } from '../../../core/board/create'
import { placedNewFrame } from '../../../core/board/place'
import type { Frame, Parameter } from '../../../core/board/schema'
import { problemWithSlider } from '../../../core/board/sliderProblem'
import { nameOfFrame } from '../../../core/code/describe'
import { dispatch, select } from '../../../store/actions'
import { freeSize, toFree } from '../../../store/area'
import { showFrame } from '../../../store/looking'
import { currentBoard, useApp } from '../../../store/state'
import { showList, useUi } from '../../../store/ui'
import { frameInHand } from '../running'
import FormShell from './FormShell'
import SliderFields from './SliderFields'

const close = () => useUi.setState({ form: null })

/** a, b, c and so on: the first letter that the frame does not use. x, y, z and t are variables of plots. */
const freeName = (parameters: readonly Parameter[]) =>
  [...'abcdkmnpqrsuvw'].find(letter => !parameters.some(({ name }) => name === letter)) ?? `a${parameters.length}`

/** A new slider for a frame. */
export default function SliderForm() {
  const frames = useApp(state => state.history.board.frames)
  const inHand = useApp(state => frameInHand(state)?.id ?? null)
  const [chosenId, setChosenId] = useState<string | null>(null)
  const frame = frames.find(({ id }) => id === (chosenId ?? inHand)) ?? frames[0]
  const [slider, setSlider] = useState(() => newParameter(freeName(frame?.parameters ?? [])))
  const problem = problemWithSlider(slider, frame?.parameters ?? [])

  const add = () => {
    const place = frame ?? addedFrame()
    if (!dispatch(frame ? { type: 'setParameters', id: place.id, parameters: [...frame.parameters, slider] } : { type: 'addFrames', frames: [{ ...place, parameters: [slider] }] })) return
    close()
    select(place.id)
    if (!frame) showFrame(place.id)
    showList()
  }
  return (
    <FormShell title="New slider" icon="parameter" action="Add to the board" isReady={problem === null} onSubmit={add} onCancel={close}>
      <p className="text-sm text-text-secondary">A slider is a number with a name. Use the name in a formula, for example {slider.name || 'a'}·x², and move the number to see what changes.</p>
      <SliderFields slider={slider} onChange={setSlider} isNew />
      {problem && <p role="alert" className="message tone-error">{problem}</p>}
      {frames.length > 1 && (
        <label className="block text-sm font-medium">
          Where
          <select className="field mt-1 font-normal" value={frame.id} onChange={({ target }) => setChosenId(target.value)}>
            {frames.map(one => <option key={one.id} value={one.id}>In {nameOfFrame(one)}</option>)}
          </select>
        </label>
      )}
    </FormShell>
  )
}

function addedFrame(): Frame {
  const { frames, view } = currentBoard()
  return { ...placedNewFrame(frames, toFree(view), freeSize(), { id: newId(), mode: '2d' }), name: nextFrameName(frames) }
}
