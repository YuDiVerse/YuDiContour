import type { Film } from '../../../core/board/film'
import { fieldsFor, WAYS, EASE_WORDS, EASES, type Motion } from '../../../core/code/animating'
import { axisNames } from '../../../core/code/axes'
import { hasGround } from '../../../core/board/coordinates'
import { tellStep } from '../../../core/code/steps'
import type { Frame } from '../../../core/board/schema'
import { canJoin, changeMotion, close, finishAnimating, hasEffect, removeStep, showForm, useAnimating, writtenBy } from '../../../store/animating'
import { WIDE } from '../../../store/screen'
import { useApp } from '../../../store/state'
import { useUi } from '../../../store/ui'
import { Checkbox, Choice } from '../../../ui/fields'
import Icon from '../../../ui/Icon'
import { useMedia } from '../useMedia'
import ColourField from './ColourField'
import FormShell from './FormShell'
import TextInput from './TextInput'

const HELP: Partial<Record<Motion['way'], string>> = {
  to: 'Drag it in the picture to where it should end, or write the numbers.',
  move: 'Drag it in the picture to where it should end, or write how far it moves.',
  appear: 'It is not there before. A formula is written sign by sign, and a curve along its length.',
  color: 'It gets this colour bit by bit.',
}

/** Says how one thing changes, and the board plays it at once. */
export default function AnimateForm() {
  const animating = useAnimating(state => state.animating)
  const frame = useApp(state => state.history.board.frames.find(({ id }) => id === animating?.frameId))
  const preview = useApp(state => state.preview)
  const isWide = useMedia(WIDE, true)
  const isAsking = useUi(state => state.isAsking) && !isWide
  if (!animating || !frame) return null
  const { motion, ways, named } = animating
  const { way } = motion
  if (isAsking) return <AskingCard />

  const { change, named: rest, problems } = writtenBy(animating, frame)
  const isReady = change !== null && hasEffect(animating, frame)
  const isMoved = way === 'to' || way === 'move'
  const names = axisNames(frame).shown
  const setNumber = (at: number) => (text: string) => changeMotion({ numbers: motion.numbers.map((old, axis) => (axis === at ? text : old)) })
  return (
    <FormShell title="Animate" icon="animate" action="Add to the board" isReady={isReady} onSubmit={finishAnimating} onCancel={close}>
      <label className="block text-sm font-medium">
        What happens
        <select className="field mt-1 font-normal" value={way} onChange={({ target }) => changeMotion({ way: target.value as Motion['way'] })}>
          {ways.map(one => <option key={one} value={one}>{WAYS[one]}</option>)}
        </select>
      </label>
      {HELP[way] && <p className="text-sm text-text-secondary">{isMoved && !hasGround(frame.coordinates) ? 'Write where it goes in the coordinates of this frame.' : HELP[way]}</p>}

      {isMoved && (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{way === 'to' ? 'At the end' : 'How far'}</legend>
          <div className={`grid gap-2 ${names.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {names.map((name, axis) => <TextInput key={name} label={name} name={`End ${name}`} value={motion.numbers[axis] ?? ''} problem={problems[`number ${axis}`]} onChange={setNumber(axis)} />)}
          </div>
        </fieldset>
      )}
      {way === 'turn' && <TextInput label="Degrees" value={motion.angle} problem={problems.angle} onChange={angle => changeMotion({ angle })} />}
      {way === 'turn' && frame.mode === '3d' && <Choice label="Around the direction of" value={motion.axis} options={[{ value: 'x', text: 'x' }, { value: 'y', text: 'y' }, { value: 'z', text: 'z' }]} onChange={axis => changeMotion({ axis })} />}
      {way === 'scale' && <TextInput label="Times as large" value={motion.factor} problem={problems.factor} onChange={factor => changeMotion({ factor })} />}
      {way === 'color' && <ColourField value={motion.color} none={null} onChange={color => { if (color) changeMotion({ color }) }} />}
      {way === 'become' && fieldsFor(named.call, frame).map(({ name, label }, index) => (
        <TextInput key={name} label={label} isWide value={motion.into[index] ?? ''} problem={problems[`text ${index}`]} onChange={text => changeMotion({ into: motion.into.map((old, at) => (at === index ? text : old)) })} />
      ))}

      {canJoin(animating) && <Checkbox label="Together with the last step" help="Otherwise it comes after that." isOn={motion.isTogether} onChange={isTogether => changeMotion({ isTogether })} />}
      {!motion.isTogether && (
        <>
          <TextInput label="Seconds" value={motion.time} problem={problems.time} onChange={time => changeMotion({ time })} />
          <label className="block text-sm font-medium">
            Speed on the way
            <select className="field mt-1 font-normal" value={motion.ease} onChange={({ target }) => changeMotion({ ease: target.value as Motion['ease'] })}>
              {EASES.map(ease => <option key={ease} value={ease}>{EASE_WORDS[ease]}</option>)}
            </select>
          </label>
        </>
      )}

      <div>
        <h3 className="mb-1 text-sm font-medium">The Python that this writes</h3>
        <pre className="px-3 py-2.5 rounded-xl bg-raised font-mono text-xs whitespace-pre-wrap break-words" data-testid="written-line">
          {!isReady ? '…' : motion.isTogether ? change : `play(${[change, ...Object.entries(rest).map(([name, value]) => `${name}=${value}`)].join(', ')})`}
        </pre>
        <p className="mt-1 text-xs text-text-secondary">In the code, {named.name} is the name of <code>{named.call.split('\n')[0]}</code>.</p>
      </div>
      <div aria-live="polite" className="text-sm">
        {preview?.status === 'failed' && <p className="message tone-error whitespace-pre-wrap break-words">{preview.message}</p>}
        {preview?.status === 'done' && preview.warnings.map(text => <p key={text} className="message tone-warning">{text}</p>)}
      </div>
      {animating.film && <Steps frame={frame} film={animating.film} />}
    </FormShell>
  )
}

/** What the animation of this frame does already. */
function Steps({ frame, film }: { frame: Frame; film: Film }) {
  if (film.timeline.steps.length === 0) return null
  return (
    <section aria-label="Steps that are there">
      <h3 className="mb-1 text-sm font-medium">Steps that are there</h3>
      <ol className="space-y-1">
        {film.timeline.steps.map((step, index) => (
          <li key={index} className="flex items-center gap-2 pl-3 rounded-xl bg-raised text-sm">
            <span className="flex-1 min-w-0 py-1.5 break-words">{index + 1}. {tellStep(film, step, frame.code, frame)}</span>
            {step.line !== undefined && <button type="button" className="key key-flat key-icon" onClick={() => removeStep(step.line!)} aria-label={`Delete step ${index + 1}`} title="Delete this step"><Icon name="trash" className="w-4 h-4" /></button>}
          </li>
        ))}
      </ol>
    </section>
  )
}

/** On a small screen the picture has the room while one moves something in it. */
function AskingCard() {
  return (
    <section aria-label="Animate" className="px-4 pt-1 pb-4 space-y-3">
      <p role="status" className="flex items-center gap-2.5 min-h-8"><Icon name="animate" className="w-5 h-5 shrink-0 text-link" />Drag it to where it should end.</p>
      <div className="flex gap-3">
        <button className="key flex-1" onClick={showForm}>Choose something else</button>
        <button className="key" onClick={close}>Cancel</button>
      </div>
    </section>
  )
}
