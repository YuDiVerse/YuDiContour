import { fireEvent, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useShortcuts } from '../../src/hooks/useShortcuts'
import { currentBoard } from '../../src/store/state'
import { frameOf, startWith } from '../store/helpers'

const ids = () => currentBoard().frames.map(({ id }) => id)
const press = (key: string, more: KeyboardEventInit = {}, target: Element = document.body) => fireEvent.keyDown(target, { key, ...more })
function focused(type: string) {
  const field = document.body.appendChild(Object.assign(document.createElement('input'), { type }))
  field.focus()
  return field
}

beforeEach(() => {
  startWith(frameOf('a'), frameOf('b'))
  renderHook(useShortcuts)
})
afterEach(() => {
  document.body.innerHTML = ''
})

describe('useShortcuts', () => {
  it('leaves page zoom to the browser', () => {
    // fireEvent returns false when a handler prevented the default action
    for (const key of ['+', '-', '=', '0']) expect(press(key, { ctrlKey: true })).toBe(true)
    expect(fireEvent.wheel(document.body, { deltaY: 100, ctrlKey: true })).toBe(true)
  })

  it('deletes the selected frame, and undoes and redoes that', () => {
    press('Delete')
    expect(ids()).toEqual(['a'])
    expect(press('z', { ctrlKey: true })).toBe(false)
    expect(ids()).toEqual(['a', 'b'])
    press('Z', { ctrlKey: true, shiftKey: true })
    expect(ids()).toEqual(['a'])
    press('z', { metaKey: true })
    press('y', { ctrlKey: true })
    expect(ids()).toEqual(['a'])
  })

  it('knows the keys in another alphabet', () => {
    press('Delete')
    press('я', { ctrlKey: true, code: 'KeyZ' })
    expect(ids()).toEqual(['a', 'b'])
  })

  it('leaves the keys to a field in which the user types, but not to a slider', () => {
    const field = focused('text')
    press('Backspace', {}, field)
    expect(press('z', { ctrlKey: true }, field)).toBe(true)
    expect(ids()).toEqual(['a', 'b'])
    press('z', { ctrlKey: true }, focused('range'))
    expect(ids()).toEqual(['a'])
  })

  it('changes nothing behind a dialog', () => {
    document.body.appendChild(document.createElement('div')).setAttribute('aria-modal', 'true')
    press('Delete')
    expect(ids()).toEqual(['a', 'b'])
  })
})
