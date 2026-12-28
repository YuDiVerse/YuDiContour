import { useState, type ReactNode } from 'react'
import { formulasOf } from '../../../core/board/coordinates'
import { STEP_SLIDER } from '../../../core/board/lesson'
import { LIMITS } from '../../../core/board/limits'
import type { Frame, Mode, Parameter } from '../../../core/board/schema'
import { problemWithSlider } from '../../../core/board/sliderProblem'
import { nameOfFrame } from '../../../core/code/describe'
import { renamedCodes } from '../../../core/code/rename'
import { clearBoard, dispatch, duplicateFrame, runByUser } from '../../../store/actions'
import { cameraFrameOf, fitCamera, lookFrom, resetCamera, setCamera } from '../../../store/cameras'
import { maximize, minimize, setFrameView } from '../../../store/looking'
import { hasFinished } from '../../../store/runner'
import { useCanSeeVersions } from '../../../store/cloud'
import { useOpenRecord } from '../../../store/saveStatus'
import { currentBoard, findFrame, useApp } from '../../../store/state'
import { toggleStraight } from '../../../store/straight'
import { mayChange, openDialog, useUi } from '../../../store/ui'
import { Checkbox, Choice, NumberField } from '../../../ui/fields'
import Icon from '../../../ui/Icon'
import { chosenFrame } from '../running'
import { valueText } from '../Sliders'
import BasisFields from './BasisFields'
import CoordinatesFields from './CoordinatesFields'
import SliderFields from './SliderFields'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-5 pt-2 pb-6 space-y-3">
      <h2 className="text-lg">{title}</h2>
      {children}
    </section>
  )
}

/** Of the selected frame, or of the board when there is none. */
export default function PropertiesTab() {
  const frame = useApp(chosenFrame)
  return frame ? <FrameProperties key={frame.id} frame={frame} /> : <BoardProperties />
}

const [LEAST_STEP, MOST_STEP] = LIMITS.gridStep

function BoardProperties() {
  const { frames, source, settings: { gridStep } } = useApp(state => state.history.board)
  const [version, canSeeVersions] = [useOpenRecord()?.version ?? 0, useCanSeeVersions()]
  return (
    <>
      <p className="px-5 pt-1 pb-4 text-sm text-text-secondary">Select a frame to see its properties. These belong to the whole board.</p>
      <Section title="Grid">
        <NumberField label="Distance between two grid lines" value={gridStep} min={LEAST_STEP} max={MOST_STEP} onChange={step => dispatch({ type: 'changeSettings', changes: { gridStep: step } })} />
      </Section>
      {source && (
        <Section title="Copied from">
          <p className="text-sm"><a href={`/s/${source.link}`} target="_blank" rel="noopener" className="link break-words">{source.title}</a></p>
          <p className="text-xs text-text-secondary">Only you see this, also when you share this board.</p>
        </Section>
      )}
      {version > 0 && canSeeVersions && (
        <Section title="Older versions">
          <button className="key" onClick={() => openDialog('versions')}><Icon name="clock" className="w-4 h-4" />Show older versions</button>
          <p className="text-xs text-text-secondary">Your account keeps one from the start of each time you worked on this board.</p>
        </Section>
      )}
      {frames.length > 0 && (
        <Section title="Start again">
          <button className="key key-danger" onClick={clearBoard}><Icon name="trash" className="w-4 h-4" />Delete all frames</button>
          <p className="text-xs text-text-secondary">Undo brings them back.</p>
        </Section>
      )}
      <AppProperties />
    </>
  )
}

/** On a phone the top bar has no room for these. */
function AppProperties() {
  return (
    <Section title="App">
      <div className="flex flex-wrap gap-2">
        <button className="key" onClick={() => openDialog('settings')}><Icon name="settings" className="w-4 h-4" />Settings</button>
        <button className="key" onClick={() => openDialog('shortcuts')}><Icon name="help" className="w-4 h-4" />Keys and touch</button>
      </div>
    </Section>
  )
}

function FrameName({ frame }: { frame: Frame }) {
  const [text, setText] = useState(frame.name ?? '')
  const [last, setLast] = useState(frame.name)
  if (last !== frame.name) {
    setLast(frame.name)
    if (text.trim() !== (frame.name ?? '')) setText(frame.name ?? '')
  }
  return (
    <label className="block text-xs text-text-secondary">
      Name
      <input
        className="field mt-1" value={text} maxLength={LIMITS.frameNameLength} placeholder={nameOfFrame(frame)}
        onChange={({ target }) => {
          setText(target.value)
          dispatch({ type: 'changeFrame', id: frame.id, changes: { name: target.value.trim() || undefined } })
        }}
        onBlur={() => setText(frame.name ?? '')}
      />
    </label>
  )
}

function FrameProperties({ frame }: { frame: Frame }) {
  const { id, mode, gridStep } = frame
  const isLesson = useApp(state => state.history.board.lesson !== undefined)
  // The steps move the slider with their number
  const parameters = frame.parameters.filter(({ name }) => !isLesson || name !== STEP_SLIDER)
  const isMaximized = useApp(state => state.maximized?.id === id)
  // A frame inside a 3D frame is a part of its picture: it has no camera and no 2D form
  const isInside3D = useApp(state => findFrame(state, frame.parentId)?.mode === '3d')
  return (
    <>
      <Section title="Frame">
        <FrameName frame={frame} />
        <Choice
          label="Kind" value={mode} onChange={(next: Mode) => dispatch({ type: 'setMode', id, mode: next })}
          options={[{ value: '2d', text: '2D', isDisabled: isInside3D }, { value: '3d', text: '3D' }]}
        />
        {isInside3D && <p className="text-xs text-text-secondary">A frame inside a 3D frame is always 3D.</p>}
        <div className="flex flex-wrap gap-2">
          {!isInside3D && <button className="key" onClick={() => (isMaximized ? minimize() : maximize(id))}><Icon name={isMaximized ? 'smaller' : 'larger'} className="w-4 h-4" />{isMaximized ? 'Back to the board' : 'Fill the board'}</button>}
          <button className="key" onClick={() => duplicateFrame(id)}><Icon name="copy" className="w-4 h-4" />Duplicate</button>
          <button className="key key-danger" onClick={() => dispatch({ type: 'deleteFrames', ids: [id] })}><Icon name="trash" className="w-4 h-4" />Delete</button>
        </div>
      </Section>

      <Section title="Coordinates">
        <CoordinatesFields
          mode={mode} coordinates={frame.coordinates ?? null} sliders={frame.parameters.map(({ name }) => name)}
          onChange={(coordinates, gesture) => dispatch({ type: 'setCoordinates', id, coordinates }, gesture)}
        />
        {frame.coordinates && (
          <Checkbox
            label="Show with straight axes" help="The same numbers, as if they were x and y. The button above the frame does this too."
            isOn={frame.coordinates.straight !== undefined} onChange={() => toggleStraight(id)}
          />
        )}
      </Section>

      <Section title="Sliders">
        {parameters.length === 0 && <p className="text-sm text-text-secondary">A slider is a number with a name that you can move and use in every formula of this frame.</p>}
        {parameters.length > 0 && <ul className="space-y-2">{parameters.map((slider, index) => <SliderItem key={index} frame={frame} slider={slider} />)}</ul>}
        <button className="key" onClick={() => { if (mayChange()) useUi.setState({ form: 'parameter' }) }}><Icon name="plus" className="w-4 h-4" />Add a slider</button>
      </Section>

      <Section title="View">{mode === '3d' ? <View3D id={id} /> : <View2D id={id} />}</Section>

      <Section title="Place and base vectors">
        <BasisFields frame={frame} />
        <NumberField label="Distance between two grid lines" value={gridStep} min={LEAST_STEP} max={MOST_STEP} onChange={step => dispatch({ type: 'changeFrame', id, changes: { gridStep: step } })} />
        {mode === '2d' && (
          <Checkbox
            label="Show what the base vectors do"
            help="Fills the unit square, and shows with dashes where it and the grid would be without these base vectors."
            isOn={frame.showsBasis ?? false}
            onChange={showsBasis => dispatch({ type: 'changeFrame', id, changes: { showsBasis } })}
          />
        )}
      </Section>
      <div className="hidden max-md:block short:block"><AppProperties /></div>
    </>
  )
}

function SliderItem({ frame: { id, parameters }, slider }: { frame: Frame; slider: Parameter }) {
  const [name, setName] = useState(slider.name)
  const [last, setLast] = useState(slider.name)
  if (last !== slider.name) {
    setLast(slider.name)
    setName(slider.name)
  }
  const others = parameters.filter(one => one !== slider)
  const problem = problemWithSlider({ ...slider, name }, others)
  const set = (next: Parameter) => parameters.map(one => (one === slider ? next : one))

  /** The code uses the name, so it changes there too, as one step of undo. */
  const rename = () => {
    if (name === slider.name) return
    if (problem) return setName(slider.name)
    const { frames } = currentBoard()
    const drawn = frames.filter(frame => hasFinished(frame))
    if (!dispatch({ type: 'renameSlider', id, name: slider.name, to: name, codes: renamedCodes(frames, slider.name, name) })) return setName(slider.name)
    for (const before of drawn) {
      const after = findFrame(useApp.getState(), before.id)
      if (after?.code !== before.code || formulasOf(after.coordinates) !== formulasOf(before.coordinates)) runByUser(before.id)
    }
  }
  return (
    <li className="rounded-[13px] bg-raised">
      <details name="sliders">
        <summary className="flex items-center gap-2 min-h-10 pointer-coarse:min-h-11 px-3 font-mono text-sm">
          <Icon name="down" className="w-4 h-4 text-text-secondary" />
          <b className="flex-1 truncate">{slider.name}</b>
          <span className="text-text-secondary">{valueText(slider)}</span>
        </summary>
        <div className="p-3 pt-1 space-y-3">
          <label className="block text-xs text-text-secondary">
            Name
            <input
              className="field mt-1 font-mono" value={name} maxLength={40} autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={problem !== null}
              onChange={({ target }) => setName(target.value.trim())} onBlur={rename} onKeyDown={({ key, currentTarget }) => { if (key === 'Enter') currentTarget.blur() }}
            />
            {problem && <span role="alert" className="block mt-0.5 text-error">{problem}</span>}
          </label>
          <NumberField label="Value" name={`Value of ${slider.name}`} value={slider.value} min={slider.min} max={slider.max} onChange={value => dispatch({ type: 'setParameters', id, parameters: set({ ...slider, value }) })} />
          <SliderFields slider={slider} onChange={next => dispatch({ type: 'setParameters', id, parameters: set(next) })} />
          <button className="key key-danger" onClick={() => dispatch({ type: 'setParameters', id, parameters: others })} aria-label={`Delete the slider ${slider.name}`}><Icon name="trash" className="w-4 h-4" />Delete</button>
        </div>
      </details>
    </li>
  )
}

function View2D({ id }: { id: string }) {
  // The view that is on the screen, when the user presses the button
  const change = (next: { x: number; y: number } | 'usual zoom') => {
    const state = useApp.getState()
    const isMaximized = state.maximized?.id === id
    const view = isMaximized ? state.maximized!.view : findFrame(state, id)!.view
    setFrameView(id, next === 'usual zoom' ? { ...view, zoom: isMaximized ? 50 : 1 } : { ...view, ...next })
  }
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={() => change({ x: 0, y: 0 })} className="key">Origin in the middle</button>
      <button onClick={() => change('usual zoom')} className="key">Usual zoom</button>
    </div>
  )
}

function View3D({ id }: { id: string }) {
  const cameraId = useApp(state => cameraFrameOf(state, id)?.id ?? id)
  const isParallel = useApp(state => findFrame(state, cameraId)?.camera.isOrthographic === true)
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => lookFrom(id, 'top')} className="key">Top</button>
        <button onClick={() => lookFrom(id, 'front')} className="key">Front</button>
        <button onClick={() => lookFrom(id, 'side')} className="key">Side</button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => fitCamera(id)} className="key">Show everything</button>
        <button onClick={() => resetCamera(id)} className="key">Usual view</button>
      </div>
      <Choice
        label="Projection" value={isParallel ? 'parallel' : 'perspective'}
        options={[{ value: 'perspective', text: 'Perspective' }, { value: 'parallel', text: 'Parallel' }]}
        onChange={value => setCamera(cameraId, { isOrthographic: value === 'parallel' ? true : undefined })}
      />
    </>
  )
}
