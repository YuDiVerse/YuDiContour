import { useEffect, useCallback } from 'react'

interface UseKeyboardHandlersProps {
  selectedFrameId: string | null
  onFrameDelete: (frameId: string) => void
}

export function useKeyboardHandlers({
  selectedFrameId,
  onFrameDelete,
}: UseKeyboardHandlersProps) {
  const handleFrameDelete = useCallback((frameId: string) => {
    onFrameDelete(frameId)
  }, [onFrameDelete])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle Delete key if no input/textarea is focused
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const activeElement = document.activeElement
        const isInputFocused = 
          activeElement instanceof HTMLInputElement ||
          activeElement instanceof HTMLTextAreaElement ||
          activeElement?.tagName === 'INPUT' ||
          activeElement?.tagName === 'TEXTAREA'
        
        if (!isInputFocused && selectedFrameId) {
          e.preventDefault()
          handleFrameDelete(selectedFrameId)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true })
  }, [selectedFrameId, handleFrameDelete])
}

