import { useId, useRef, useState } from 'react'
import { newCoordinates, systemsIn, type SystemName } from '../../../core/board/coordinates'
import { LIMITS } from '../../../core/board/limits'
import type { Coordinates, Mode } from '../../../core/board/schema'
import { textForForm, toPython } from '../../../core/code/formula'
import { readNumber, writeNumber } from '../../../core/code/number'
import { CODE_NAMES } from '../../../core/math/coordinates'
import { Checkbox, Choice, NumberField } from '../../../ui/fields'
import AnglePicture from './AnglePicture'
import TextInput from './TextInput'

const NAMES: Record<SystemName, string> = { polar: 'Polar', logarithmic: 'Logarithmic', cylindrical: 'Cylindrical', spherical: 'Spherical', own: 'Own' }

const HELP: Record<SystemName, string> = {
  polar: 'A point is (r, θ): how far from the middle, and in which direction. A graph is r = f(θ).',
  logarithmic: 'Equal steps multiply, so 1, 10 and 100 are equally far apart. Only positive numbers have a place.',
  cylindrical: 'A point is (r, θ, z): polar coordinates with a height. A surface is z = f(r, θ).',
  spherical: 'A point is (r, θ, φ). θ goes around, and φ comes down from the z axis. A surface is r = f(θ, φ).',
  own: 'Your formulas say where a point with these coordinates lies.',
}

type Own = Extract<Coordinates, { type: 'own' }>

interface Props {
  mode: Mode
  coordinates: Coordinates | null
  /** Names that the formulas can use. */
  sliders: readonly string[]
  /** All changes with the same `gesture` are one step of undo. */
  onChange: (coordinates: Coordinates | null, gesture?: string) => void
}

/** What the numbers of a frame mean. */
export default function CoordinatesFields({ mode, coordinates, sliders, onChange }: Props) {
  const type = coordinates?.type ?? 'straight'
  return (
    <>
      <Choice
        label="What the numbers mean" value={type}
        options={[{ value: 'straight' as const, text: 'Straight' }, ...systemsIn(mode).map(value => ({ value, text: NAMES[value] }))]}
        onChange={next => onChange(next === 'straight' ? null : newCoordinates(next, mode))}
      />
      {coordinates && <p className="text-sm text-text-secondary">{HELP[coordinates.type]}</p>}
      {(type === 'polar' || type === 'cylindrical' || type === 'spherical') && <AnglePicture type={type} />}
      {coordinates?.type === 'logarithmic' && <LogarithmFields coordinates={coordinates} onChange={onChange} />}
      {coordinates?.type === 'own' && <OwnFields coordinates={coordinates} sliders={sliders} onChange={onChange} />}
      {coordinates && (
        <Checkbox
          label="Bend shapes too"
          help="Circles, polygons and other shapes have straight sides and equal distances. Without this, they say why they are not drawn here."
          isOn={coordinates.bendsShapes ?? false}
          onChange={isOn => {
            const { bendsShapes: _, ...rest } = coordinates
            onChange(isOn ? { ...rest, bendsShapes: true } : rest)
          }}
        />
      )}
    </>
  )
}

const BASES = [{ value: '10', text: '10' }, { value: '2', text: '2' }, { value: 'e', text: 'e' }] as const
const [LEAST_BASE, MOST_BASE] = LIMITS.logarithmBase

function LogarithmFields({ coordinates, onChange }: { coordinates: Extract<Coordinates, { type: 'logarithmic' }>; onChange: Props['onChange'] }) {
  // The straight axes were for the old numbers
  const { straight: _, ...rest } = coordinates
  const { x, y, base } = rest
  const change = (next: Partial<typeof rest>) => onChange({ ...rest, ...next })
  return (
    <>
      <Choice
        label="Axes with a logarithm" value={x && y ? 'both' : x ? 'x' : 'y'} options={[{ value: 'x', text: 'x' }, { value: 'y', text: 'y' }, { value: 'both', text: 'Both' }]}
        onChange={axes => change({ x: axes !== 'y', y: axes !== 'x' })}
      />
      <div className="grid grid-cols-[1fr_7rem] items-end gap-3">
        <Choice label="Base" value={base === Math.E ? 'e' : String(base)} options={BASES} onChange={next => change({ base: next === 'e' ? Math.E : Number(next) })} />
        <NumberField label="Another base" value={Number(base.toPrecision(12))} min={LEAST_BASE} max={MOST_BASE} onChange={next => change({ base: next })} />
      </div>
    </>
  )
}

const PLACES = ['x', 'y', 'z'] as const
const VARIABLES = CODE_NAMES.own

function OwnFields({ coordinates, sliders, onChange }: { coordinates: Own; sliders: readonly string[]; onChange: Props['onChange'] }) {
  const { straight: _, ...rest } = coordinates
  const size = rest.z === undefined ? 2 : 3
  const variables = VARIABLES.slice(0, size)
  const gesture = useGesture()
  return (
    <>
      <div className="space-y-2" onFocus={gesture.next}>
        {PLACES.slice(0, size).map(name => (
          <FormulaField key={name} name={name} code={rest[name]!} variables={variables} sliders={sliders} onChange={code => onChange({ ...rest, [name]: code }, gesture.now())} />
        ))}
      </div>
      <fieldset className="space-y-2" onFocus={gesture.next}>
        <legend className="mb-1 text-sm font-medium">Where the grid goes</legend>
        {variables.map(name => (
          <RangeField key={name} name={name} range={rest[name]!} onChange={range => onChange({ ...rest, [name]: range }, gesture.now())} />
        ))}
      </fieldset>
      <p className="text-xs text-text-secondary">You can use {[...variables, ...sliders].join(', ')} in the formulas.</p>
    </>
  )
}

/** What somebody types in one field is one step of undo. */
function useGesture() {
  const id = useId()
  const count = useRef(0)
  return { next: () => { count.current++ }, now: () => `coordinates ${id} ${count.current}` }
}

/** Follows the value from outside, for example after undo, and keeps what somebody types. */
function useText(value: string, isSame: (text: string) => boolean) {
  const [text, setText] = useState(value)
  const [last, setLast] = useState(value)
  if (last !== value) {
    setLast(value)
    if (!isSame(text)) setText(value)
  }
  return [text, setText] as const
}

function FormulaField({ name, code, variables, sliders, onChange }: { name: string; code: string; variables: readonly string[]; sliders: readonly string[]; onChange: (code: string) => void }) {
  const read = (text: string) => toPython(text, { variables, sliders, result: name })
  const [text, setText] = useText(textForForm(code, variables) ?? code, one => read(one).code === code)
  const { problem, unknown } = read(text)
  const missing = unknown.length > 0 ? `${unknown.join(' and ')} ${unknown.length > 1 ? 'have' : 'has'} no value. Make a slider for it first.` : undefined
  return (
    <TextInput
      label={`${name} =`} name={`Place ${name}`} isWide value={text} problem={problem ?? missing}
      onChange={next => {
        setText(next)
        const result = read(next)
        if (result.problem === undefined && result.unknown.length === 0 && result.code.length <= LIMITS.mappingLength) onChange(result.code)
      }}
    />
  )
}

function RangeField({ name, range, onChange }: { name: string; range: readonly [number, number]; onChange: (range: [number, number]) => void }) {
  const [texts, setTexts] = useState(() => range.map(writeNumber))
  const [last, setLast] = useState(range)
  const values = texts.map(readNumber)
  if (last[0] !== range[0] || last[1] !== range[1]) {
    setLast(range)
    if (values.some((value, index) => value !== range[index])) setTexts(range.map(writeNumber))
  }
  const problems: (string | undefined)[] = values.map(value => (value === null ? 'Enter a number' : undefined))
  if (values[0] !== null && values[1] !== null && values[0] >= values[1]) problems[1] = `The end of ${name} must be larger than its start.`
  const change = (index: number) => (text: string) => {
    const next = texts.map((old, at) => (at === index ? text : old))
    setTexts(next)
    const [low, high] = next.map(readNumber)
    if (low !== null && high !== null && low < high && Math.max(-low, high) <= LIMITS.coordinate) onChange([low, high])
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      <TextInput label={`${name} from`} value={texts[0]} problem={problems[0]} onChange={change(0)} />
      <TextInput label="to" name={`${name} to`} value={texts[1]} problem={problems[1]} onChange={change(1)} />
    </div>
  )
}
