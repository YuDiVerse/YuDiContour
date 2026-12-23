import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import DrawingGuide from '../../src/components/DrawingGuide'
import { withPoint } from '../../src/core/board/draft'
import { select } from '../../src/store/actions'
import { draftFor, setDraft, useDraft } from '../../src/store/draft'
import { useApp } from '../../src/store/state'
import { frameNow, frameOf, startWith } from '../store/helpers'

const end = vi.fn()
const button = (name: string) => screen.getByRole('button', { name })
const addPoint = (...point: [number, number, number]) => act(() => setDraft(withPoint(draftFor(frameNow('space')!), point)))

beforeEach(() => {
  end.mockClear()
  startWith(frameOf('flat'), frameOf('space', { mode: '3d' }))
  render(<DrawingGuide onDrawingEnd={end} />)
})

it('leads from the origin to the frame, on the plane that the user chose', () => {
  expect(button('Finish')).toBeDisabled()
  fireEvent.click(button('yz'))
  addPoint(1, 2, 3)
  expect(screen.getByText(/end of the base vector i/)).toBeInTheDocument()
  // Its origin is on this plane already
  expect(button('xy')).toBeDisabled()
  fireEvent.click(button('Finish'))
  expect(end).toHaveBeenCalledOnce()
  expect(frameNow(useApp.getState().selectedId!)).toMatchObject({ parentId: 'space', origin: [1, 2, 3], basis: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] })
})

it('says why a click changed nothing', () => {
  act(() => setDraft(draftFor(frameNow('space')!), 'A reason'))
  expect(screen.getByRole('alert')).toHaveTextContent('A reason')
})

it('forgets what was begun when another frame is selected', () => {
  addPoint(1, 2, 3)
  act(() => select('flat'))
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
  expect(useDraft.getState().draft).toBeNull()
})
