import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newCoordinates } from '../../src/core/board/coordinates'
import type { Coordinates } from '../../src/core/board/schema'
import CoordinatesFields from '../../src/features/board/panel/CoordinatesFields'
import { dispatch, undoChange } from '../../src/store/actions'
import { chooseMode, drawnParts, useDraft } from '../../src/store/draft'
import { toggleStraight } from '../../src/store/straight'
import { useApp } from '../../src/store/state'
import { frameNow, frameOf, startWith } from '../store/helpers'

vi.mock('../../src/runtime/python', async () => (await import('../store/fakePython')).python)

const now = () => frameNow('a')!.coordinates
const steps = () => useApp.getState().history.past.length

function Fields() {
  const frame = useApp(state => state.history.board.frames[0])
  return (
    <CoordinatesFields
      mode={frame.mode} coordinates={frame.coordinates ?? null} sliders={['k']}
      onChange={(coordinates, gesture) => dispatch({ type: 'setCoordinates', id: 'a', coordinates }, gesture)}
    />
  )
}
function open(coordinates: Coordinates | undefined, mode: '2d' | '3d' = '2d') {
  startWith(frameOf('a', { mode, coordinates, parameters: [{ name: 'k', value: 1, min: 0, max: 3, step: 1 }] }))
  render(<Fields />)
}
const field = (name: string) => screen.getByRole('textbox', { name })
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))

describe('the fields for coordinates', () => {
  it('offer the systems of the kind of frame, and go back to straight axes', () => {
    open(undefined)
    expect(screen.getAllByRole('radio').map(one => one.closest('label')?.textContent)).toEqual(['Straight', 'Polar', 'Logarithmic', 'Own'])
    choose('Polar')
    expect(now()).toEqual({ type: 'polar' })
    choose('Straight')
    expect(now()).toBeUndefined()
  })

  it('change the axes and the base of a logarithm', () => {
    open({ type: 'logarithmic', x: false, y: true, base: 10 })
    choose('Both')
    choose('2')
    expect(now()).toEqual({ type: 'logarithmic', x: true, y: true, base: 2 })
  })

  it('write a formula as people do, as one step of undo, and keep a wrong one out of the board', () => {
    open(newCoordinates('own', '2d'))
    const before = now()
    const count = steps()
    fireEvent.focus(field('Place x'))
    type('Place x', 'k u²')
    type('Place x', 'k u² + v')
    expect(now()).toMatchObject({ x: 'k*u**2 + v' })
    expect(steps()).toBe(count + 1)
    type('Place x', 'k u² + ')
    expect(now()).toMatchObject({ x: 'k*u**2 + v' })
    type('Place x', 'm u')
    expect(screen.getByText('m has no value. Make a slider for it first.')).toBeTruthy()
    expect(now()).toMatchObject({ x: 'k*u**2 + v' })
    undoChange()
    expect(now()).toEqual(before)
  })

  it('take ends such as 2π, and say when they are the wrong way round', () => {
    open(newCoordinates('own', '2d'))
    type('v to', '2π')
    expect(now()).toMatchObject({ v: [expect.any(Number), 2 * Math.PI] })
    type('v from', '7')
    expect(screen.getByText('The end of v must be larger than its start.')).toBeTruthy()
    expect(now()).toMatchObject({ v: [expect.any(Number), 2 * Math.PI] })
  })

  it('bend shapes only when the user wants it', () => {
    open({ type: 'spherical' }, '3d')
    const box = screen.getByRole('checkbox', { name: /Bend shapes too/ })
    fireEvent.click(box)
    expect(now()).toEqual({ type: 'spherical', bendsShapes: true })
    fireEvent.click(box)
    expect(now()).toEqual({ type: 'spherical' })
  })
})

describe('straight axes', () => {
  it.each([['2d', 'polar'], ['2d', 'logarithmic'], ['2d', 'own'], ['3d', 'cylindrical'], ['3d', 'spherical'], ['3d', 'own']] as const)('come and go in %s %s and change nothing else', (mode, system) => {
    const coordinates = newCoordinates(system, mode)
    startWith(frameOf('a', { mode, coordinates }))
    toggleStraight('a')
    expect(now()).toEqual({ ...coordinates, straight: { shift: expect.any(Array), scale: expect.any(Array) } })
    const { shift, scale } = now()!.straight!
    expect([...shift, ...scale].every(Number.isFinite)).toBe(true)
    // The angle from the axis z grows downwards
    expect(scale.map(Math.sign)).toEqual(system === 'spherical' ? [1, 1, -1] : scale.map(() => 1))
    toggleStraight('a')
    expect(now()).toEqual(coordinates)
  })

  it('do nothing for a frame that has them already', () => {
    startWith(frameOf('a'))
    const count = steps()
    toggleStraight('a')
    expect(steps()).toBe(count)
  })
})

describe('a new frame', () => {
  beforeEach(() => { useDraft.setState({ mode: '2d', coordinates: null }) })

  it('gets the chosen coordinates, as far as its kind has them', () => {
    expect(drawnParts()).toEqual({ mode: '2d' })
    useDraft.setState({ coordinates: { type: 'polar' } })
    expect(drawnParts()).toEqual({ mode: '2d', coordinates: { type: 'polar' } })
    chooseMode('3d')
    expect(drawnParts().coordinates?.type).not.toBe('polar')
  })
})
