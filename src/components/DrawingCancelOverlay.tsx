import { memo } from 'react'

interface DrawingCancelOverlayProps {
  onCancel: () => void
  isVisible: boolean
}

function DrawingCancelOverlay({ onCancel, isVisible }: DrawingCancelOverlayProps) {
  if (!isVisible) return null

  return (
    <div className="absolute top-4 right-4 z-50">
      <button
        onClick={onCancel}
        onTouchEnd={(e) => {
          e.preventDefault()
          onCancel()
        }}
        className="px-4 py-2 bg-red-500 text-white rounded-lg shadow-lg hover:bg-red-600 active:bg-red-700 transition-colors text-sm font-medium"
        aria-label="Cancel drawing"
        style={{ WebkitTapHighlightColor: 'transparent' }}
      >
        Cancel (ESC)
      </button>
    </div>
  )
}

export default memo(DrawingCancelOverlay)

