import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, renderHook } from '@testing-library/react'
import { useKeyboardHandlers } from '../../src/hooks/useKeyboardHandlers'

describe('useKeyboardHandlers', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    document.documentElement.removeAttribute('style')
  })

  it('leaves page zoom to the browser', () => {
    renderHook(() => useKeyboardHandlers({ selectedFrameId: 'a', onFrameDelete: vi.fn() }))

    // fireEvent returns false when a handler prevented the default action
    for (const key of ['+', '-', '=', '0']) {
      expect(fireEvent.keyDown(document.body, { key, ctrlKey: true })).toBe(true)
    }
    expect(fireEvent.wheel(document.body, { deltaY: 100, ctrlKey: true })).toBe(true)

    document.documentElement.style.zoom = '1.5'
    fireEvent(window, new Event('resize'))
    expect(document.documentElement.style.zoom).toBe('1.5')
  })

  it('deletes the selected frame, but not while the user types', () => {
    const onFrameDelete = vi.fn()
    renderHook(() => useKeyboardHandlers({ selectedFrameId: 'a', onFrameDelete }))

    const input = document.body.appendChild(document.createElement('textarea'))
    input.focus()
    fireEvent.keyDown(input, { key: 'Backspace' })
    expect(onFrameDelete).not.toHaveBeenCalled()

    input.blur()
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(onFrameDelete).toHaveBeenCalledExactlyOnceWith('a')
  })
})
