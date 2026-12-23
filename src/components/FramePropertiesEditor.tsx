import { useState } from 'react'
import type { Frame } from '../core/board/schema'
import { isDegenerate } from '../core/math/affine'
import { orthonormalBasis, unitBasis, type Basis } from '../core/math/basis'
import { length, type Vec2, type Vec3 } from '../core/math/vec'
import { dispatch } from '../store/actions'
import { Checkbox, NumberField, Slider } from './fields'

const AXES = ['X', 'Y', 'Z'] as const
const VECTORS = [
  { name: 'Base I', colour: 'var(--color-base-i)' },
  { name: 'Base J', colour: 'var(--color-base-j)' },
  { name: 'Base K', colour: 'var(--color-base-k)' },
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

/** The origin and the base vectors of a frame. */
export function FramePropertiesEditor({ frame }: { frame: Frame }) {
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

  const warning = refused ?? warningFor(frame)
  return (
    <div className="space-y-4">
      {warning && (
        <div role="status" className="p-3 bg-warning/20 border border-warning/50 rounded-sm text-sm text-warning">{warning}</div>
      )}

      <div>
        <h3 className="text-sm font-medium text-text-secondary mb-2">Origin</h3>
        <div className={`grid gap-2 ${size === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {AXES.slice(0, size).map((axis, index) => (
            <NumberField
              key={axis}
              label={axis}
              name={`Origin ${axis}`}
              value={origin[index]}
              onChange={value => dispatch({ type: 'changeFrame', id, changes: { origin: replaced(origin, index, value) } })}
            />
          ))}
        </div>
      </div>

      {VECTORS.slice(0, size).map(({ name, colour }, row) => (
        <div key={name}>
          <h3 className="text-sm font-medium mb-2" style={{ color: colour }}>{name} Vector</h3>
          <div className="space-y-2">
            {AXES.slice(0, size).map((axis, index) => (
              <Slider
                key={axis}
                label={axis}
                name={`${name} ${axis}`}
                value={basis[row][index]}
                min={-2}
                max={2}
                onChange={value => {
                  const wanted = replaced(basis, row, replaced(basis[row], index, value))
                  changeBasis(wanted, isNormalized ? vectors => orthonormalBasis(vectors, row as 0 | 1 | 2) : undefined)
                }}
              />
            ))}
          </div>
        </div>
      ))}

      <Checkbox
        label="Normalize base vectors"
        help="Base vectors get the length 1. When you change one, the others turn with it and stay at right angles."
        isOn={isNormalized}
        onChange={isOn => setIsNormalized(isOn && changeBasis(basis, unitBasis))}
      />
      {mode === '2d' && (
        <Checkbox
          label="Show what the base vectors do"
          help="Fills the unit square and shows with dashes where it and the grid would be without these base vectors."
          isOn={frame.showsBasis ?? false}
          onChange={showsBasis => dispatch({ type: 'changeFrame', id, changes: { showsBasis } })}
        />
      )}
    </div>
  )
}
