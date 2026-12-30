import { useId } from 'react'
import { changeWay, fieldsOf, isStart, modesFor, rangesOf, resizeMatrix, WAYS, wayOf, type Field, type Form, type Range } from '../../../core/code/builders'
import { LIMITS } from '../../../core/board/limits'
import { isName } from '../../../core/code/call'
import { nameOfFrame } from '../../../core/code/describe'
import type { Frame, Mode } from '../../../core/board/schema'
import { axisNames } from '../../../core/code/axes'
import { addSliders, cancelBuilding, changeForm, chooseTarget, chooseWay, finishBuilding, frameOf, slidersIn, targetsOf, typeNumbers, useBuilding, writtenBy, type Building } from '../../../store/building'
import { nextColour } from '../../../store/preferences'
import { WIDE } from '../../../store/screen'
import { useApp } from '../../../store/state'
import { Choice } from '../../../ui/fields'
import Icon from '../../../ui/Icon'
import { TOOLS } from '../tools'
import { useClickText } from '../useClickText'
import { useMedia } from '../useMedia'
import { usePython } from '../usePython'
import ColourField from './ColourField'
import FormShell from './FormShell'
import LookFields from './LookFields'
import TextInput, { useFirstInput } from './TextInput'
import { useShallow } from 'zustand/react/shallow'

const HELP: Record<string, string> = {
  'function graph': 'Write it as on paper, for example 2x² − 1, sin x or a·e^(−x).',
  'curve path': 'Where a point is at the time t.',
  'curve equation': 'All points where the equation is true, for example x² + y² = 4.',
  'surface height': 'The height z above every point (x, y).',
  'surface equation': 'All points where the equation is true, for example x² + y² + z² = 9.',
  'matrix area': 'The area that the columns of the matrix span. Its size is the determinant.',
  'matrix numbers': 'The matrix as it is written on paper.',
  'text words': 'Press Enter for a new line.',
  'text formula': 'Write it in LaTeX, for example \\frac{a}{b}, x^2 or \\sqrt{x}.',
}

/** Where the coordinates are not x, y and z, the formulas are other ones. */
function helpFor(kind: string, frame: Frame): string | undefined {
  const { shown, order } = axisNames(frame)
  const over = order.slice(0, -1).map(axis => shown[axis]).join(' and ')
  const angles = shown.filter(name => name === 'θ' || name === 'φ')
  const unit = angles.length > 0 ? ` ${angles.join(' and ')} ${angles.length > 1 ? 'are' : 'is'} in radians, so a whole turn is 2π.` : ''
  if (kind === 'function graph' || kind === 'surface height') return `How ${shown[order.at(-1)!]} follows from ${over}.${unit}`
  if (kind === 'curve path') return `The coordinates ${shown.join(', ')} of a point at the time t.${unit}`
  return kind.endsWith('equation') ? `All points whose coordinates make the equation true.${unit}` : undefined
}

const EMPTY: readonly never[] = []

/** The open form of a builder. The board shows at once what it would draw. */
export default function BuilderForm() {
  const building = useBuilding(state => state.building)
  return building && <OpenForm building={building} />
}

function OpenForm({ building }: { building: Building }) {
  const { form, line } = building
  const frame = useApp(state => frameOf(state, building))
  const python = usePython()
  const preview = useApp(state => state.preview)
  const click = useClickText()
  const isWide = useMedia(WIDE, true)
  if (!frame) return null
  if (click && !isWide) return <PlacingCard building={building} text={click} />

  const way = wayOf(form)
  const written = writtenBy(building, frame)
  const { problems, unknown } = written
  const tool = TOOLS.find(({ name }) => name === form.builder)!
  const setValue = (name: string) => (value: string) => changeForm({ ...form, values: { ...form.values, [name]: value } })
  const missing = unknown.filter(name => isName(name) && name.length <= 40)
  // A name without a value is no mistake yet. The offer to make a slider says what to do
  const shownProblems = missing.length > 0 ? Object.fromEntries(Object.entries(problems).filter(([, text]) => !text.endsWith('no value yet.'))) : problems
  const sliders = slidersIn(frame, building)
  const ways = Object.entries(WAYS[form.builder])
  const kind = `${form.builder} ${form.way}`
  const help = (frame.coordinates && helpFor(kind, frame)) ?? HELP[kind]

  return (
    <FormShell title={line === null ? `New ${tool.label.toLowerCase()}` : `Change the ${tool.label.toLowerCase()}`} icon={tool.icon} action={line === null ? 'Add to the board' : 'Save the change'} isReady={written.line !== null} onSubmit={finishBuilding} onCancel={cancelBuilding}>
      {ways.length > 1 && line === null && (
        <Choice
          label="Kind" isLabelHidden value={form.way} options={ways.map(([value, { label }]) => ({ value, text: label }))}
          onChange={next => chooseWay(changeWay(form, next, nextColour(0), frame))}
        />
      )}
      {help && <p className="text-sm text-text-secondary">{help}</p>}

      {form.builder === 'matrix' && <MatrixFields form={form} mode={frame.mode} problems={shownProblems} />}
      <Fields key={`${form.way} ${frame.mode} ${frame.coordinates?.type}`} fields={fieldsOf(form, frame).filter(({ kind, name }) => (!way.isText || kind !== 'number') && !isStart(name))} form={form} problems={shownProblems} setValue={setValue} isFirst />
      {form.builder === 'vector' && <Fields title="Where it starts" prefix="Start" fields={fieldsOf(form, frame).filter(({ name }) => isStart(name))} form={form} problems={shownProblems} setValue={setValue} isFirst={false} />}
      {way.isText && <LookFields form={form} frame={frame} problems={shownProblems} setValue={setValue} />}
      {missing.length > 0 && (
        <div className="message tone-warning flex items-center gap-3">
          <span className="flex-1">{missing.length === 1 ? `Shall ${missing[0]} be a number that you can move?` : `Shall ${missing.join(' and ')} be numbers that you can move?`}</span>
          <button type="button" className="key" onClick={() => addSliders(missing)}>{missing.length === 1 ? `Make a slider for ${missing[0]}` : 'Make sliders'}</button>
        </div>
      )}
      {rangesOf(form, frame).map(range => <RangeFields key={range.variable} range={range} form={form} problems={shownProblems} setValue={setValue} />)}
      {sliders.length > 0 && <p className="text-xs text-text-secondary">You can use {sliders.map(({ name }) => name).join(', ')} in every field.</p>}

      <ColourField value={form.color} none={way.noColor} onChange={color => changeForm({ ...form, color })} />
      {line === null && <Target building={building} />}

      <div>
        <h3 className="mb-1 text-sm font-medium">The line of Python that this writes</h3>
        <pre className="px-3 py-2.5 rounded-xl bg-raised font-mono text-xs whitespace-pre-wrap break-words" data-testid="written-line">{written.line ?? '…'}</pre>
      </div>
      <div aria-live="polite" className="text-sm">
        {preview?.status === 'failed' && <p className="message tone-error whitespace-pre-wrap break-words">{preview.message}</p>}
        {preview?.status === 'done' && preview.warnings.map(text => <p key={text} className="message tone-warning">{text}</p>)}
        {python.state === 'loading' && <p className="text-text-secondary">The picture appears as soon as Python has loaded.</p>}
      </div>
    </FormShell>
  )
}

/** On a small screen the picture has the room while one puts something into it. */
function PlacingCard({ building, text }: { building: Building; text: string }) {
  const { label, icon } = TOOLS.find(({ name }) => name === building.form.builder)!
  return (
    <section aria-label={`New ${label.toLowerCase()}`} className="px-4 pt-1 pb-4 space-y-3">
      <p role="status" className="flex items-center gap-2.5 min-h-8"><Icon name={icon} className="w-5 h-5 shrink-0 text-link" />{text}</p>
      <div className="flex gap-3">
        <button className="key flex-1" onClick={typeNumbers}>Type the numbers</button>
        <button className="key" onClick={cancelBuilding}>Cancel</button>
      </div>
    </section>
  )
}

interface PartProps {
  form: Form
  problems: Readonly<Record<string, string>>
  setValue: (name: string) => (value: string) => void
}

function Fields({ fields, form, problems, setValue, isFirst, title = 'Components', prefix = 'Coordinate' }: PartProps & { fields: readonly Field[]; isFirst: boolean; title?: string; prefix?: string }) {
  if (fields.length === 0) return null
  const [{ name, kind, label }] = fields
  if (kind === 'text' || kind === 'latex') return <LongInput label={label} isCode={kind === 'latex'} value={form.values[name] ?? ''} problem={problems[name]} onChange={setValue(name)} />
  const areNumbers = fields.every(({ kind }) => kind === 'number')
  const inputs = fields.map(({ name, label }, index) => (
    <TextInput
      key={name} label={label} isWide={!areNumbers} isFirst={isFirst && index === 0} value={form.values[name] ?? ''} problem={problems[name]} onChange={setValue(name)}
      name={areNumbers ? `${prefix} ${label}` : label === 'Equation' ? label : `Formula for ${label.replace(/\s*=$/, '')}`}
    />
  ))
  if (!areNumbers) return <div className="space-y-2">{inputs}</div>
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{title}</legend>
      <div className={`grid gap-2 ${fields.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>{inputs}</div>
    </fieldset>
  )
}

function LongInput({ label, isCode, value, problem, onChange }: { label: string; isCode: boolean; value: string; problem?: string; onChange: (value: string) => void }) {
  const id = useId()
  const input = useFirstInput<HTMLTextAreaElement>(true)
  return (
    <div>
      <textarea
        ref={input} value={value} aria-label={label} aria-invalid={problem !== undefined} aria-describedby={problem ? id : undefined} rows={2} maxLength={LIMITS.formulaLength}
        autoCapitalize={isCode ? 'off' : undefined} autoCorrect={isCode ? 'off' : undefined} spellCheck={!isCode} onChange={({ target }) => onChange(target.value)}
        className={`field resize-y ${isCode ? 'font-mono' : ''}`}
      />
      {problem && <p id={id} className="mt-1 text-xs text-error">{problem}</p>}
    </div>
  )
}

function RangeFields({ range: { name, from, to }, form, problems, setValue }: PartProps & { range: Range & { name: string } }) {
  return (
    <fieldset className="grid grid-cols-2 gap-2">
      <legend className="sr-only">Range of {name}</legend>
      <TextInput label={`${name} from`} value={form.values[from] ?? ''} problem={problems[from]} onChange={setValue(from)} />
      <TextInput label="to" name={`${name} to`} value={form.values[to] ?? ''} problem={problems[to]} onChange={setValue(to)} />
    </fieldset>
  )
}

const MOST_ROWS = 6

function MatrixFields({ form, mode, problems }: { form: Form; mode: Mode; problems: Readonly<Record<string, string>> }) {
  const { matrix, way } = form
  const [rows, columns] = [matrix.length, matrix[0].length]
  const resize = (nextRows: number, nextColumns: number) => changeForm({ ...form, matrix: resizeMatrix(matrix, nextRows, nextColumns) })
  const problem = Object.entries(problems).find(([name]) => name.includes(','))
  return (
    <div className="space-y-3">
      <div className="flex items-stretch justify-center gap-2">
        <span className="w-2 border-[1.5px] border-r-0 border-text-primary" aria-hidden="true" />
        <div className="grid gap-1.5 py-1.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(2.75rem, 5rem))` }}>
          {matrix.flatMap((row, r) => row.map((value, c) => (
            <input
              key={`${r},${c}`} className="field font-mono text-center px-1!" value={value} aria-label={`Row ${r + 1}, column ${c + 1}`} aria-invalid={`${r},${c}` in problems}
              autoComplete="off" autoCapitalize="off" spellCheck={false}
              onChange={({ target }) => changeForm({ ...form, matrix: matrix.map((old, i) => (i === r ? old.map((one, j) => (j === c ? target.value : one)) : old)) })}
            />
          )))}
        </div>
        <span className="w-2 border-[1.5px] border-l-0 border-text-primary" aria-hidden="true" />
      </div>
      {problem && <p className="text-xs text-error text-center">{problem[1]}</p>}
      {way === 'area'
        ? mode === '3d' && <Choice label="Size" isLabelHidden value={String(rows)} options={[{ value: '2', text: '2 × 2: an area' }, { value: '3', text: '3 × 3: a volume' }]} onChange={size => resize(Number(size), Number(size))} />
        : (
          <div className="flex justify-center gap-4">
            <Count label="Rows" value={rows} onChange={next => resize(next, columns)} />
            <Count label="Columns" value={columns} onChange={next => resize(rows, next)} />
          </div>
        )}
    </div>
  )
}

function Count({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1 text-sm">
      {label}
      <button type="button" className="key key-flat key-icon" disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label={`Fewer ${label.toLowerCase()}`}><Icon name="minus" className="w-4 h-4" /></button>
      <span className="font-mono">{value}</span>
      <button type="button" className="key key-flat key-icon" disabled={value >= MOST_ROWS} onClick={() => onChange(value + 1)} aria-label={`More ${label.toLowerCase()}`}><Icon name="plus" className="w-4 h-4" /></button>
    </div>
  )
}

/** Which frame gets it. */
function Target({ building: { form, frameId, isNewFrame } }: { building: Building }) {
  const frames = useApp(useShallow(state => targetsOf(state, form)))
  const mode = useApp(state => state.history.board.frames.find(({ id }) => id === frameId)?.mode)
  const modes = modesFor(form)
  return (
    <label className="block text-sm font-medium">
      Where
      <select
        className="field mt-1 font-normal" value={isNewFrame ? `new ${mode}` : frameId}
        onChange={({ target: { value } }) => chooseTarget(value.startsWith('new ') ? { mode: value.slice(4) as Mode } : { id: value })}
      >
        {modes.map(one => <option key={one} value={`new ${one}`}>In a new {one.toUpperCase()} frame</option>)}
        {(frames ?? EMPTY).map(frame => <option key={frame.id} value={frame.id}>In {nameOfFrame(frame)} ({frame.mode.toUpperCase()})</option>)}
      </select>
    </label>
  )
}
