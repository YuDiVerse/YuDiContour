import { mappingOf } from '../../../core/math/coordinates'

/** Which angle is which: a point, its distance and its angles, calculated with the same rule that the frame uses. */

type Place = readonly number[]
const COLOURS = ['var(--color-base-i)', 'var(--color-base-j)', 'var(--color-base-k)'] as const
/** The point of the picture. */
const [R, THETA, PHI, HEIGHT] = [1, 0.9, 0.75, 0.75]
const STEPS = 24

const SUMMARY = {
  polar: 'r is the distance from the middle. θ is the angle from the first base vector, against the clock.',
  cylindrical: 'r is the distance from the z axis, θ the angle around it from the x axis, and z the height.',
  spherical: 'r is the distance from the middle, θ the angle around the z axis from the x axis, and φ the angle down from the z axis.',
} as const

export default function AnglePicture({ type }: { type: keyof typeof SUMMARY }) {
  const isFlat = type === 'polar'
  const at = (...coordinates: number[]): Place => mappingOf({ type })(coordinates.map(value => Float64Array.of(value))).map(([value]) => value)
  // In space x comes to the viewer, y goes to the right and z up, as in a new frame
  const toScreen = ([x, y, z = 0]: Place) => (isFlat ? [52 + 78 * x, 104 - 78 * y] : [92 - 42 * x + 82 * y, 84 + 34 * x + 14 * y - 74 * z])
  const line = (...places: Place[]) => `M${places.map(place => toScreen(place).map(value => value.toFixed(1)).join(' ')).join('L')}`
  const turn = (to: number, place: (angle: number) => Place) => line(...Array.from({ length: STEPS + 1 }, (_, step) => place((step / STEPS) * to)))
  const point = isFlat ? at(R, THETA) : type === 'spherical' ? at(1.15 * R, THETA, PHI) : at(R, THETA, HEIGHT)
  const zero: Place = [0, 0, 0]
  const foot: Place = [point[0], point[1], 0]
  const onFloor = (r: number, angle: number): Place => [r * Math.cos(angle), r * Math.sin(angle), 0]
  const middle = (a: Place, b: Place): Place => a.map((value, axis) => (value + b[axis]) / 2)
  const label = (text: string, colour: string, place: Place, dx: number, dy: number) => {
    const [x, y] = toScreen(place)
    return <text x={x + dx} y={y + dy} fill={colour} className="font-mono text-[13px] font-semibold" textAnchor="middle">{text}</text>
  }
  const [x, y] = toScreen(point)
  const top: Place = [0, 0, HEIGHT]
  return (
    <svg viewBox="0 0 200 124" className="block w-full max-w-72 mx-auto" role="img" aria-label={SUMMARY[type]} fill="none" strokeWidth={1.75} strokeLinecap="round">
      <g stroke="var(--color-text-secondary)" opacity={0.55}>
        <path d={line(zero, [1.3, 0, 0])} />
        <path d={line(zero, [0, isFlat ? 1.2 : 1.15, 0])} />
        {!isFlat && <path d={line(zero, [0, 0, 1.05])} />}
        {!isFlat && <path d={line(zero, foot, point)} strokeDasharray="3 4" />}
      </g>
      <path d={turn(THETA, angle => onFloor(isFlat ? 0.4 : 0.5, angle))} stroke={COLOURS[1]} />
      {label('θ', COLOURS[1], onFloor(isFlat ? 0.4 : 0.5, THETA / 2), isFlat ? 11 : 2, isFlat ? 2 : 14)}
      {type === 'cylindrical' ? (
        <>
          <path d={line(top, point)} stroke={COLOURS[0]} />
          {label('r', COLOURS[0], middle(top, point), 0, -6)}
          <path d={line(foot, point)} stroke={COLOURS[2]} />
          {label('z', COLOURS[2], middle(foot, point), 10, 4)}
        </>
      ) : (
        <>
          <path d={line(zero, point)} stroke={COLOURS[0]} />
          {label('r', COLOURS[0], middle(zero, point), isFlat ? -8 : 9, isFlat ? -5 : 8)}
        </>
      )}
      {type === 'spherical' && <path d={turn(PHI, angle => at(0.55, THETA, angle))} stroke={COLOURS[2]} />}
      {type === 'spherical' && label('φ', COLOURS[2], at(0.55, THETA, PHI / 2), 4, -7)}
      <circle cx={x} cy={y} r={4} fill="var(--color-text-primary)" />
    </svg>
  )
}
