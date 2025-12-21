import { useState, memo } from 'react'
import type { CoordinateFrame, ViewportState } from '../types'
import { areVectorsCollinear } from '../utils/vectorUtils'
import { getFrameType } from '../utils/frameTypeUtils'
import ParameterSliders from './ParameterSliders'
import Modal from './Modal'
import { FramePropertiesEditor } from './FramePropertiesEditor'
import { FrameViewportControls } from './FrameViewportControls'

interface PropertiesPanelProps {
  selectedFrame: CoordinateFrame | null
  allFrames?: CoordinateFrame[]
  onFrameUpdate: (frameId: string, updates: Partial<CoordinateFrame>) => void
  onFrameViewportChange?: (frameId: string, viewport: ViewportState) => void
  onCodeRun?: (frameId: string, code: string) => void
  onFrameDelete?: (frameId: string) => void
  onSwitchFrameMode?: (frameId: string, newMode: '2d' | '3d') => void
  onMaximizeFrame?: (frameId: string) => void
  onMinimizeFrame?: () => void
  isMaximized?: boolean
}

function PropertiesPanel({
  selectedFrame,
  allFrames = [],
  onFrameUpdate,
  onFrameViewportChange,
  onCodeRun,
  onFrameDelete,
  onSwitchFrameMode,
  onMaximizeFrame,
  onMinimizeFrame,
  isMaximized = false,
}: PropertiesPanelProps) {
  const [modeSwitchModal, setModeSwitchModal] = useState<{ isOpen: boolean; newMode: '2d' | '3d' | null }>({
    isOpen: false,
    newMode: null,
  })
  const [error, setError] = useState<string | null>(null)

  if (!selectedFrame) {
    return null
  }

  // Calculate degenerate status for display
  const baseIMagnitude = Math.sqrt(selectedFrame.baseI[0] ** 2 + selectedFrame.baseI[1] ** 2)
  const baseJMagnitude = Math.sqrt(selectedFrame.baseJ[0] ** 2 + selectedFrame.baseJ[1] ** 2)
  const areZero = baseIMagnitude < 1e-10 && baseJMagnitude < 1e-10
  const areCollinear = !areZero && areVectorsCollinear(selectedFrame.baseI, selectedFrame.baseJ)
  const isDegenerate = areZero || areCollinear
  
  let degenerateStatus: string | null = null
  let degenerateColor = ''
  if (areZero) {
    degenerateStatus = 'Degenerate: Zero base vectors (grid collapsed to a point)'
    degenerateColor = 'text-red-500'
  } else if (areCollinear) {
    degenerateStatus = 'Degenerate: Collinear base vectors (grid collapsed to a line)'
    degenerateColor = 'text-orange-500'
  }

  const handleDelete = () => {
    if (selectedFrame && onFrameDelete) {
      onFrameDelete(selectedFrame.id)
    }
  }

  const frameType = selectedFrame ? getFrameType(selectedFrame, allFrames) : null
  const frameTypeLabel = frameType === '3d-viewport' ? '3D Viewport' : frameType === '3d' ? '3D' : '2D'

  const handleModeSwitchClick = (newMode: '2d' | '3d') => {
    if (!selectedFrame || !onSwitchFrameMode) return
    setModeSwitchModal({ isOpen: true, newMode })
  }

  const handleModeSwitchConfirm = () => {
    if (!selectedFrame || !onSwitchFrameMode || !modeSwitchModal.newMode) return
    onSwitchFrameMode(selectedFrame.id, modeSwitchModal.newMode)
    setModeSwitchModal({ isOpen: false, newMode: null })
  }

  const handleMaximizeClick = () => {
    if (!selectedFrame || !onMaximizeFrame) return
    onMaximizeFrame(selectedFrame.id)
  }

  const handleMinimizeClick = () => {
    if (!onMinimizeFrame) return
    onMinimizeFrame()
  }

  return (
    <div className="h-full px-4 pt-4 pb-0 flex flex-col min-h-0">
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        <h2 className="text-lg font-semibold text-text-primary">Frame Properties</h2>
        {onFrameDelete && selectedFrame && (
          <button
            onClick={handleDelete}
            className="px-3 py-1.5 text-sm font-medium text-red-500 hover:text-red-600 hover:bg-red-500/20 border border-red-500/50 hover:border-red-500 rounded-lg transition-all duration-200"
            title="Delete Frame (Delete key)"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
            </svg>
          </button>
        )}
      </div>

      {/* Frame Type Indicator */}
      {selectedFrame && (
        <div className="mb-4 flex items-center gap-2 flex-shrink-0">
          <span className="text-xs px-2 py-1 rounded bg-primary/20 text-primary font-medium">
            {frameTypeLabel}
          </span>
          {isMaximized ? (
            <button
              onClick={handleMinimizeClick}
              className="px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded transition-colors"
              title="Minimize (F11 or Esc)"
            >
              Minimize
            </button>
          ) : (
            onMaximizeFrame && (
              <button
                onClick={handleMaximizeClick}
                className="px-2 py-1 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded transition-colors"
                title="Maximize (F11)"
              >
                Maximize
              </button>
            )
          )}
        </div>
      )}

      {/* Mode Toggle */}
      {selectedFrame && onSwitchFrameMode && (
        <div className="mb-4 flex-shrink-0">
          <label className="block text-sm font-medium text-text-secondary mb-2">
            Mode
          </label>
          <div className="flex gap-2">
            <button
              onClick={() => selectedFrame.mode !== '2d' && handleModeSwitchClick('2d')}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded transition-colors ${
                selectedFrame.mode === '2d'
                  ? 'bg-primary text-white'
                  : 'bg-bg-primary text-text-secondary hover:bg-bg-secondary'
              }`}
            >
              2D
            </button>
            <button
              onClick={() => selectedFrame.mode !== '3d' && handleModeSwitchClick('3d')}
              className={`flex-1 px-3 py-2 text-sm font-medium rounded transition-colors ${
                selectedFrame.mode === '3d'
                  ? 'bg-primary text-white'
                  : 'bg-bg-primary text-text-secondary hover:bg-bg-secondary'
              }`}
            >
              3D
            </button>
          </div>
        </div>
      )}

      {/* Mode Switch Confirmation Modal */}
      <Modal
        isOpen={modeSwitchModal.isOpen}
        onClose={() => setModeSwitchModal({ isOpen: false, newMode: null })}
        title="Switch Frame Mode"
        message={`Switching this frame to ${modeSwitchModal.newMode?.toUpperCase()} mode will clear all frame content (vectors, functions, plots, etc.). This action cannot be undone.\n\nAre you sure you want to continue?`}
        confirmText="Switch Mode"
        cancelText="Cancel"
        onConfirm={handleModeSwitchConfirm}
        onCancel={() => setModeSwitchModal({ isOpen: false, newMode: null })}
        variant="danger"
      />

      {degenerateStatus && (
        <div className={`mb-4 p-3 bg-warning/20 border border-warning/50 rounded text-sm font-medium ${degenerateColor} flex-shrink-0`}>
          {degenerateStatus}
        </div>
      )}
      
      {error && !isDegenerate && (
        <div className="mb-4 p-2 bg-error/20 border border-error/50 rounded text-sm text-error flex-shrink-0">
          {error}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto properties-panel-scrollable" style={{ WebkitOverflowScrolling: 'touch' }}>
        <div className="pb-4">
        <div className="space-y-4">
        {/* Frame Properties Editor */}
        <FramePropertiesEditor
          selectedFrame={selectedFrame}
          onFrameUpdate={onFrameUpdate}
          onErrorChange={setError}
        />

        {/* Viewport Controls */}
        <FrameViewportControls
          selectedFrame={selectedFrame}
          allFrames={allFrames}
          onFrameViewportChange={onFrameViewportChange}
        />

        {/* Parameter Sliders */}
        <ParameterSliders
          selectedFrame={selectedFrame}
          onParameterChange={(frameId, parameters) => {
            onFrameUpdate(frameId, { parameters })
          }}
          onCodeRun={onCodeRun}
        />
        </div>
        </div>
      </div>
    </div>
  )
}

export default memo(PropertiesPanel)
