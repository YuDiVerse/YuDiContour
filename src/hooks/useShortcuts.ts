import { useEffect } from 'react'
import { dispatch, redoChange, undoChange } from '../store/actions'
import { useApp } from '../store/state'

/** Fields that have their own undo and use of the Delete key. A slider has neither. */
function isTyping(): boolean {
  const active = document.activeElement
  return active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement
    || (active instanceof HTMLInputElement && active.type !== 'range' && active.type !== 'checkbox')
}

/** The Latin letter of a key, also when the keyboard is set to another alphabet. */
const letterOf = ({ key, code }: KeyboardEvent) => (/^[a-z]$/i.test(key) ? key : code.replace(/^Key/, '')).toLowerCase()

/** Undo, redo, and Delete for the selected frame. */
export function useShortcuts() {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTyping() || document.querySelector('[aria-modal="true"]')) return
      const { selectedId } = useApp.getState()
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault()
        dispatch({ type: 'deleteFrames', ids: [selectedId] })
      } else if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const letter = letterOf(event)
        const isRedo = letter === 'y' ? !event.shiftKey : letter === 'z' && event.shiftKey
        if (letter !== 'z' && !isRedo) return
        event.preventDefault()
        if (isRedo) redoChange()
        else undoChange()
      }
    }
    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true })
  }, [])
}
