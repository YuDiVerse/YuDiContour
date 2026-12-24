import { useState } from 'react'
import type { Frame } from '../../../core/board/schema'
import { isDegenerate } from '../../../core/math/affine'
import { orthonormalBasis, unitBasis, type Basis } from '../../../core/math/basis'
import { length, type Vec2, type Vec3 } from '../../../core/math/vec'
import { dispatch } from '../../../store/actions'
import { Checkbox, NumberField } from '../../../ui/fields'

const AXES = ['x', 'y', 'z'] as const
const VECTORS = [
  { name: 'i', colour: 'var(--color-base-i)' },
  { name: 'j', colour: 'var(--color-base-j)' },
  { name: 'k', colour: 'var(--color-base-k)' },
] as const

const replaced = <T extends readonly unknown[]>(list: T, index: number, value: T[number]) =>
  list.map((old, at) => (at === index ? value : old)) as unknown as T

/** A 2D frame uses only two components of two vectors. The others wait for the change to 3D. */
const flat = ([i, j]: Basis): Basis => [[i[0], i[1], 0], [j[0], j[1], 0], [0, 0, 1]]
const withFlat = ([i, j, k]: Basis, [a, b]: Basis): Basis => [[a[0], a[1], i[2]], [b[0], b[1], j[2]], k]

const isFlat = (basis: Basis) => isDegenerate<Vec3>({ origin: [0, 0, 0], basis })

function warningFor({ mode, basis }: Frame): string | null {
  if (mode === '3d') return isFlat(basis) ? 'The base vectors are zero or lie in one plane, so the frame is flat.' : null
  const [i, j] = basis
  const plane = [i, j].map(([x, y]): Vec2 => [x, y])
  if (plane.every(vector => length(vector) === 0)) return 'Both base vectors are zero, so the frame is only a point.'
  return isDegenerate({ origin: [0, 0], basis: plane }) ? 'The base vectors are on one line, so the frame is only a line.' : null
}

/** The sliders of the components go so far. A field takes every number. */
const REACH = 3

/** The origin and the base vectors of a frame. */
export default function BasisFields({ frame }: { frame: Frame }) {
  const [isNormalized, setIsNormalized] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const { id, mode, origin, basis } = frame
  const size = mode === '3d' ? 3 : 2

  /** `calculate` gets the vectors as the frame uses them, and gives null when there is no answer. */
  const changeBasis = (wanted: Basis, calculate: (basis: Basis) => Basis | null = same => same) => {
    const result = calculate(size === 3 ? wanted : flat(wanted))
    // A flat frame can come from 2D. The way out has flat steps, because a slider changes one number
    if (!result || (size === 3 && isFlat(result) && !isFlat(basis))) {
      setRefused(size === 3 ? 'The three base vectors must not be zero or lie in one plane.' : 'A zero vector cannot get the length 1.')
      return false
    }
    setRefused(null)
    return dispatch({ type: 'changeFrame', id, changes: { basis: size === 3 ? result : withFlat(wanted, result) } })
  }
  const change = (row: number, index: number, value: number) =>
    changeBasis(replaced(basis, row, replaced(basis[row], index, value)), isNormalized ? vectors => orthonormalBasis(vectors, row as 0 | 1 | 2) : undefined)

  const warning = refused ?? warningFor(frame)
  return (
    <>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Origin</legend>
        <div className={`grid gap-2 ${size === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {AXES.slice(0, size).map((axis, index) => (
            <NumberField
              key={axis} label={axis} name={`Origin ${axis}`} value={origin[index]}
              onChange={value => dispatch({ type: 'changeFrame', id, changes: { origin: replaced(origin, index, value) } })}
            />
          ))}
        </div>
      </fieldset>
      {VECTORS.slice(0, size).map(({ name, colour }, row) => (
        <fieldset key={name}>
          <legend className="mb-1 text-sm font-medium">Base vector <b className="font-mono" style={{ color: colour }}>{name}</b></legend>
          {AXES.slice(0, size).map((axis, index) => (
            <div key={axis} className="flex items-center gap-2">
              <span className="w-3 text-xs font-mono text-text-secondary">{axis}</span>
              <input
                type="range" className="slider" aria-label={`${name} ${axis}, slider`} min={-REACH} max={REACH} step={0.05} value={basis[row][index]} style={{ accentColor: colour }}
                onChange={({ target }) => change(row, index, Number(target.value))}
              />
              <div className="w-20 shrink-0 -mt-1"><NumberField label="" name={`${name} ${axis}`} value={Number(basis[row][index].toFixed(6))} onChange={value => change(row, index, value)} /></div>
            </div>
          ))}
        </fieldset>
      ))}
      {warning && <p role="status" className="message tone-warning">{warning}</p>}
      <Checkbox
        label="Keep the length 1 and right angles"
        help="When you change one base vector, the others turn with it."
        isOn={isNormalized}
        onChange={isOn => setIsNormalized(isOn && changeBasis(basis, unitBasis))}
      />
    </>
  )
}
