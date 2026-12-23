import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import PropertiesPanel from '../../src/components/PropertiesPanel'
import { undoChange } from '../../src/store/actions'
import { currentBoard, findFrame, useApp } from '../../src/store/state'
import type { Frame } from '../../src/core/board/schema'
import { frameNow, frameOf, startWith } from '../store/helpers'

function Panel({ id }: { id: string }) {
  const frame = useApp(state => findFrame(state, id))
  return frame ? <PropertiesPanel frame={frame} /> : null
}
const show = (...frames: Frame[]) => {
  startWith(...frames)
  render(<Panel id="a" />)
}
const set = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const basis = () => frameNow('a')!.basis

describe('origin and base vectors', () => {
  beforeEach(() => show(frameOf('a')))

  it('changes them, and the code with them', () => {
    set('Origin X', '5')
    set('Base J Y', '1.5')
    expect(frameNow('a')).toMatchObject({ origin: [5, 0, 0], basis: [[1, 0, 0], [0, 1.5, 0], [0, 0, 1]] })
    expect(frameNow('a')!.code).toContain('origin = np.array([5, 0])')
    expect(frameNow('a')!.code).toContain('base_j = np.array([0, 1.5])')
  })

  it('says when an origin is not a number, and shows the old one when the user leaves', () => {
    set('Origin X', '')
    expect(screen.getByText('Enter a number')).toBeInTheDocument()
    expect(frameNow('a')!.origin).toEqual([0, 0, 0])
    fireEvent.blur(screen.getByLabelText('Origin X'))
    expect(screen.queryByText('Enter a number')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Origin X')).toHaveValue(0)
  })

  it('follows undo', () => {
    set('Origin X', '5')
    expect(screen.getByLabelText('Origin X')).toHaveValue(5)
    fireEvent.click(document.body)
    undoChange()
    expect(frameNow('a')!.origin).toEqual([0, 0, 0])
  })

  it('warns when nothing or only a line is left of a frame', () => {
    set('Base J X', '2')
    set('Base J Y', '0')
    expect(screen.getByRole('status')).toHaveTextContent('on one line')
    set('Base J X', '0')
    set('Base I X', '0')
    expect(screen.getByRole('status')).toHaveTextContent('only a point')
  })
})

describe('normalized base vectors', () => {
  it('have the length 1 and stay at right angles', () => {
    show(frameOf('a', { basis: [[2, 0, 0.5], [0, 1.5, 0], [0, 0, 1]] }))
    fireEvent.click(screen.getByLabelText('Normalize base vectors'))
    // The third component belongs to the 3D form of the frame and stays
    expect(basis()).toEqual([[1, 0, 0.5], [0, 1, 0], [0, 0, 1]])
    set('Base I Y', '1')
    const half = Math.SQRT1_2
    basis().slice(0, 2).forEach((vector, row) => [[half, half], [-half, half]][row].forEach((value, i) => expect(vector[i]).toBeCloseTo(value, 12)))
  })

  it('cannot come from a zero vector', () => {
    show(frameOf('a', { basis: [[0, 0, 0], [0, 1, 0], [0, 0, 1]] }))
    fireEvent.click(screen.getByLabelText('Normalize base vectors'))
    expect(screen.getByLabelText('Normalize base vectors')).not.toBeChecked()
    expect(screen.getByRole('status')).toHaveTextContent('A zero vector cannot get the length 1')
  })
})

describe('3D', () => {
  it('has three components, and refuses base vectors in one plane', () => {
    show(frameOf('a', { mode: '3d' }))
    set('Origin Z', '4')
    set('Base K X', '0.5')
    expect(frameNow('a')).toMatchObject({ origin: [0, 0, 4], basis: [[1, 0, 0], [0, 1, 0], [0.5, 0, 1]] })
    set('Base K Z', '0')
    expect(basis()[2]).toEqual([0.5, 0, 1])
    expect(screen.getByRole('status')).toHaveTextContent('must not be zero or lie in one plane')
  })

  it('lets the user out of a flat basis that came from 2D', () => {
    show(frameOf('a', { basis: [[0, 0, 0], [0, 0, 0], [0, 0, 1]] }))
    click('3D')
    expect(screen.getByRole('status')).toHaveTextContent('so the frame is flat')
    set('Base I X', '1')
    expect(screen.getByRole('status')).toHaveTextContent('so the frame is flat')
    set('Base J Y', '1')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(basis()).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
  })

  it('looks from the sides and back, with its own projection', () => {
    show(frameOf('a', { mode: '3d', camera: { position: [4, 5, 6], target: [1, 1, 1] } }))
    click('Parallel')
    click('Front')
    const away = Math.sqrt(9 + 16 + 25)
    expect(frameNow('a')!.camera).toEqual({ position: [1, expect.closeTo(1 - away, 10), 1], target: [1, 1, 1], isOrthographic: true })
    click('Reset View')
    expect(frameNow('a')!.camera).toEqual({ position: [12, 7, 8], target: [0, 0, 0], isOrthographic: true })
    click('Perspective')
    expect(frameNow('a')!.camera.isOrthographic).toBeUndefined()
  })

  it('has the camera of the frame around it, and shows everything there', () => {
    show(frameOf('outer', { mode: '3d' }), frameOf('a', { mode: '3d', parentId: 'outer', origin: [100, 0, 0] }))
    click('Fit')
    expect(frameNow('outer')!.camera.target).toEqual([100, 0, 0])
    expect(frameNow('a')!.camera.target).toEqual([0, 0, 0])
  })

  it('has one up axis for all frames, which this browser remembers', () => {
    show(frameOf('a', { mode: '3d' }))
    const up = within(screen.getByRole('group', { name: 'Up axis' }))
    expect(up.getByRole('button', { name: 'z' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(up.getByRole('button', { name: 'y' }))
    expect(up.getByRole('button', { name: 'y' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('yudimath-up-axis')).toBe('y')
    click('Top')
    expect(frameNow('a')!.camera.position[1]).toBeGreaterThan(16)
    fireEvent.click(up.getByRole('button', { name: 'z' }))
  })

  it('has no 2D form and no maximized view inside another 3D frame', () => {
    show(frameOf('outer', { mode: '3d' }), frameOf('a', { mode: '3d', parentId: 'outer' }))
    expect(screen.getByRole('button', { name: '2D' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Maximize' })).not.toBeInTheDocument()
  })
})

describe('the frame', () => {
  beforeEach(() => show(frameOf('a', { view: { x: 3, y: 4, zoom: 2 } })))

  it('changes its mode without a question, because that can be undone', () => {
    const { code } = frameNow('a')!
    click('3D')
    expect(frameNow('a')!.mode).toBe('3d')
    undoChange()
    expect(frameNow('a')).toMatchObject({ mode: '2d', code })
  })

  it('moves its view back', () => {
    click('Move to Origin')
    expect(frameNow('a')!.view).toEqual({ x: 0, y: 0, zoom: 2 })
    click('Reset Zoom')
    expect(frameNow('a')!.view.zoom).toBe(1)
  })

  it('can be copied, maximized and deleted', () => {
    click('Maximize')
    expect(useApp.getState().maximized?.id).toBe('a')
    click('Minimize')
    click('Duplicate')
    expect(currentBoard().frames).toHaveLength(2)
    click('Delete')
    expect(frameNow('a')).toBeUndefined()
  })
})

describe('parameters', () => {
  beforeEach(() => show(frameOf('a')))

  it('get the names t1, t2 and so on', () => {
    expect(screen.getByText(/No parameters/)).toBeInTheDocument()
    click('+ Add')
    click('+ Add')
    set('t2', '3.5')
    expect(frameNow('a')!.parameters).toEqual([{ name: 't1', value: 0 }, { name: 't2', value: 3.5 }])
    expect(frameNow('a')!.code).toContain('t2 = 3.5')
    fireEvent.click(screen.getByTitle('Remove t1'))
    click('+ Add')
    expect(frameNow('a')!.parameters.map(({ name }) => name)).toEqual(['t2', 't3'])
  })
})
