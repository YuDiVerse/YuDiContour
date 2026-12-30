import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Dialog from '../../src/ui/Dialog'

const cancel = (element: HTMLElement, bubbles: boolean) => {
  const event = createEvent('cancel', element, { bubbles, cancelable: true })
  fireEvent(element, event)
  return event
}

it('closes with Escape, and not when the user chooses no file in it', () => {
  const onClose = vi.fn()
  render(<Dialog title="Share" onClose={onClose}><input type="file" aria-label="File" /></Dialog>)
  expect(cancel(screen.getByLabelText('File'), true).defaultPrevented).toBe(false)
  expect(onClose).not.toHaveBeenCalled()
  // The page closes it, not the browser
  expect(cancel(screen.getByRole('dialog'), false).defaultPrevented).toBe(true)
  expect(onClose).toHaveBeenCalledOnce()
})
