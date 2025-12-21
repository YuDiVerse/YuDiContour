import { useState, useRef, useCallback } from 'react'
import CanvasRenderer from './components/CanvasRenderer'
import Toolbar from './components/Toolbar'
import FrameEditorPanel from './components/FrameEditorPanel'
import LoadingOverlay from './components/LoadingOverlay'
import Modal from './components/Modal'
import ErrorBoundary from './components/ErrorBoundary'
import MaximizedFrameView from './components/MaximizedFrameView'
import { useWorkspace } from './hooks/useWorkspace'
import { useModal } from './hooks/useModal'
import { useAutoExecution } from './hooks/useAutoExecution'
import { useKeyboardHandlers } from './hooks/useKeyboardHandlers'
import { useFrameUpdates } from './hooks/useFrameUpdates'
import { downloadWorkspace, importWorkspaceFromFile } from './utils/exportImport'
import { zoomCameraDistance } from './utils/camera3D'
import { getDefaultCamera3D } from './utils/frameModeSwitching'
import { magnitude3D, subtract3D } from './utils/vector3D'
import type { ViewportState, CoordinateFrame, WorkspaceState } from './types'
import { MIN_ZOOM, MAX_ZOOM, DEFAULT_ZOOM, ZOOM_STEP_MULTIPLIER } from './utils/constants'

function App() {
  const workspace = useWorkspace({ persist: true })
  const [isDrawing, setIsDrawing] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const { modalState, openModal, closeModal } = useModal()

  const handleGridStepChange = (gridStep: number) => {
    workspace.updateViewport({ gridStep })
  }

  const handleZoomIn = () => {
    const currentZoom = workspace.viewport.zoom
    const newZoom = Math.min(currentZoom * ZOOM_STEP_MULTIPLIER, MAX_ZOOM)
    workspace.updateViewport({ zoom: newZoom })
  }

  const handleZoomOut = () => {
    const currentZoom = workspace.viewport.zoom
    const newZoom = Math.max(currentZoom / ZOOM_STEP_MULTIPLIER, MIN_ZOOM)
    workspace.updateViewport({ zoom: newZoom })
  }

  const handleZoomReset = () => {
    workspace.updateViewport({ zoom: DEFAULT_ZOOM })
  }

  const handleFrameCreated = (frame: CoordinateFrame, parentFrameId: string | null) => {
    console.log('[App] Frame created:', frame)
    console.log('[App] Parent frame ID:', parentFrameId)
    workspace.addFrame(frame, parentFrameId)
    setIsDrawing(false)
  }

  const handleFrameViewportChange = (frameId: string, newViewport: ViewportState) => {
    workspace.updateFrameViewport(frameId, newViewport)
  }

  const [autoExecuteCode, setAutoExecuteCode] = useState<string | null>(null)
  const [autoExecuteFrameId, setAutoExecuteFrameId] = useState<string | null>(null)
  const isSliderTriggeredRef = useRef<boolean>(false) // Track if execution is slider-triggered

  const {
    handleFrameUpdate,
    handleCodeChange,
    handleVectorsUpdate,
    handleFunctionsUpdate,
    handleParametricPlotsUpdate,
    handleImplicitPlotsUpdate,
    handleSurfacePlotsUpdate,
    handleImplicitSurfaces3DUpdate,
    handleDeterminantFillsUpdate,
    handleFormulasUpdate,
    handleVectorsClear,
    handleFunctionsClear,
    handleParametricPlotsClear,
    handleImplicitPlotsClear,
    handleSurfacePlotsClear,
    handleImplicitSurfaces3DClear,
    handleDeterminantFillsClear,
    handleFormulasClear,
  } = useFrameUpdates({
    frames: workspace.frames,
    updateFrame: workspace.updateFrame,
    setAutoExecuteCode,
    setAutoExecuteFrameId,
    isSliderTriggeredRef,
  })
  
  const { autoExecutionResult } = useAutoExecution({
    autoExecuteCode,
    autoExecuteFrameId,
    isSliderTriggeredRef,
    workspaceViewport: workspace.viewport,
    frames: workspace.frames,
    onVectorsUpdate: handleVectorsUpdate,
    onFunctionsUpdate: handleFunctionsUpdate,
    onParametricPlotsUpdate: handleParametricPlotsUpdate,
    onImplicitPlotsUpdate: handleImplicitPlotsUpdate,
    onSurfacePlotsUpdate: handleSurfacePlotsUpdate,
    onImplicitSurfaces3DUpdate: handleImplicitSurfaces3DUpdate,
    onDeterminantFillsUpdate: handleDeterminantFillsUpdate,
    onFormulasUpdate: handleFormulasUpdate,
    onVectorsClear: handleVectorsClear,
    onFunctionsClear: handleFunctionsClear,
    onParametricPlotsClear: handleParametricPlotsClear,
    onImplicitPlotsClear: handleImplicitPlotsClear,
    onSurfacePlotsClear: handleSurfacePlotsClear,
    onImplicitSurfaces3DClear: handleImplicitSurfaces3DClear,
    onDeterminantFillsClear: handleDeterminantFillsClear,
    onFormulasClear: handleFormulasClear,
    setAutoExecuteCode,
    setAutoExecuteFrameId,
  })
  

  const handleCodeRun = (_frameId: string, _code: string) => {
    // Code execution is handled by CodePanel, this is just a callback
    // Future: Could add logging or other side effects here
    // Clear auto-execute trigger after execution
    setAutoExecuteCode(null)
    setAutoExecuteFrameId(null)
    // Don't clear external execution result here - let CodePanel handle it
    // Manual execution results are stored in localExecutionResult in CodePanel
  }

  const handleExportWorkspace = () => {
    const workspaceState: WorkspaceState = {
      viewport: workspace.viewport,
      frames: workspace.frames,
      selectedFrameId: workspace.selectedFrameId,
    }
    downloadWorkspace(workspaceState)
  }

  const handleImportWorkspace = async (file: File) => {
    const imported = await importWorkspaceFromFile(file)
    if (!imported) {
      openModal({
        title: 'Import Failed',
        message: 'Failed to import workspace. The file may be invalid or corrupted.',
        confirmText: 'OK',
        onConfirm: () => {},
        variant: 'danger',
      })
      return
    }

    // Show modal to ask user if they want to replace, merge, or cancel
    openModal({
      title: 'Import Workspace',
      message: 'How would you like to import the workspace?\n\n• Replace: Replace current workspace with imported one\n• Merge: Add imported frames to current workspace\n• Cancel: Abort import',
      confirmText: 'Replace',
      secondaryText: 'Merge',
      cancelText: 'Cancel',
      onConfirm: () => {
        // Replace: set the entire workspace state
        workspace.setWorkspace(imported)
      },
      onSecondary: () => {
        // Merge: add imported frames to existing ones, update viewport if needed
        const mergedFrames = [...workspace.frames, ...imported.frames]
        workspace.setWorkspace({
          viewport: imported.viewport, // Use imported viewport
          frames: mergedFrames,
          selectedFrameId: imported.selectedFrameId || workspace.selectedFrameId,
        })
      },
      onCancel: () => {
        // Cancel: do nothing, just close the modal
      },
    })
  }

  const handleImportClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      await handleImportWorkspace(file)
      // Reset input so same file can be selected again
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleFrameDelete = useCallback((frameId: string) => {
    workspace.removeFrame(frameId)
  }, [workspace])

  // Handle keyboard events and prevent browser zoom
  useKeyboardHandlers({
    selectedFrameId: workspace.selectedFrameId,
    onFrameDelete: handleFrameDelete,
  })

  return (
    <ErrorBoundary>
      <div className="h-full bg-bg-primary text-text-primary relative overflow-hidden">
        <LoadingOverlay />
        <CanvasRenderer
        viewport={workspace.viewport}
        onViewportChange={workspace.setViewport}
        frames={workspace.frames}
        isDrawing={isDrawing}
        onDrawingModeChange={setIsDrawing}
        onFrameCreated={handleFrameCreated}
        selectedFrameId={workspace.selectedFrameId}
        onFrameSelected={workspace.setSelectedFrameId}
        onFrameViewportChange={handleFrameViewportChange}
      />
      {/* Header overlay in top-left corner */}
      <div className="absolute top-4 left-4 z-10 bg-panel-bg/90 backdrop-blur-sm border border-border rounded-lg px-4 py-2 shadow-lg">
        <h1 className="text-xl font-bold text-text-primary">YuDiMath</h1>
        <p className="text-xs text-text-secondary">Linear Algebra & Calculus Visualizer</p>
      </div>
      {/* Toolbar at bottom left - higher z-index when maximized */}
      {(() => {
        // Use maximized frame's viewport if a frame is maximized
        const maximizedFrame = workspace.maximizedFrameId 
          ? workspace.frames.find(f => f.id === workspace.maximizedFrameId)
          : null
        const activeViewport = maximizedFrame 
          ? (maximizedFrame.maximizedViewport || maximizedFrame.viewport)
          : workspace.viewport
        
        const handleMaximizedZoomIn = () => {
          if (maximizedFrame && maximizedFrame.frameType === '3d-viewport' && activeViewport.camera3D) {
            // For 3D viewport, zoom by moving camera closer to target
            const zoomDelta = -1.0
            const newCamera = zoomCameraDistance(activeViewport.camera3D, zoomDelta)
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              camera3D: newCamera,
            })
          } else if (maximizedFrame) {
            // For 2D frames, use standard zoom
            const currentZoom = activeViewport.zoom || 1
            const newZoom = Math.min(currentZoom * ZOOM_STEP_MULTIPLIER, MAX_ZOOM)
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              zoom: newZoom,
            })
          } else {
            handleZoomIn()
          }
        }
        
        const handleMaximizedZoomOut = () => {
          if (maximizedFrame && maximizedFrame.frameType === '3d-viewport' && activeViewport.camera3D) {
            // For 3D viewport, zoom by moving camera away from target
            const zoomDelta = 1.0
            const newCamera = zoomCameraDistance(activeViewport.camera3D, zoomDelta)
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              camera3D: newCamera,
            })
          } else if (maximizedFrame) {
            // For 2D frames, use standard zoom
            const currentZoom = activeViewport.zoom || 1
            const newZoom = Math.max(currentZoom / ZOOM_STEP_MULTIPLIER, MIN_ZOOM)
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              zoom: newZoom,
            })
          } else {
            handleZoomOut()
          }
        }
        
        const handleMaximizedZoomReset = () => {
          if (maximizedFrame && maximizedFrame.frameType === '3d-viewport' && activeViewport.camera3D) {
            // Reset 3D camera to default
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              camera3D: getDefaultCamera3D(),
            })
          } else if (maximizedFrame) {
            // For 2D frames, reset zoom
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              zoom: DEFAULT_ZOOM,
            })
          } else {
            handleZoomReset()
          }
        }
        
        const getZoomValue = () => {
          if (maximizedFrame && maximizedFrame.frameType === '3d-viewport' && activeViewport.camera3D) {
            const forward = subtract3D(activeViewport.camera3D.target, activeViewport.camera3D.position)
            const distance = magnitude3D(forward)
            const defaultDistance = 10
            return defaultDistance / distance
          }
          // For maximized 2D frames, show the frame's zoom (not the effective zoom)
          // The frame's zoom is independent of the main grid zoom
          if (maximizedFrame) {
            return maximizedFrame.viewport.zoom || 1
          }
          return activeViewport.zoom || 1
        }
        
        const handleMaximizedGridStepChange = (step: number) => {
          if (maximizedFrame) {
            handleFrameViewportChange(maximizedFrame.id, {
              ...activeViewport,
              gridStep: step,
            })
          } else {
            handleGridStepChange(step)
          }
        }
        
        return (
          <div className={maximizedFrame ? 'absolute bottom-4 left-4 z-[60]' : 'absolute bottom-4 left-4 z-10'}>
            <Toolbar
              gridStep={activeViewport.gridStep}
              onGridStepChange={handleMaximizedGridStepChange}
              zoom={getZoomValue()}
              onZoomIn={handleMaximizedZoomIn}
              onZoomOut={handleMaximizedZoomOut}
              onZoomReset={handleMaximizedZoomReset}
              onExport={handleExportWorkspace}
              onImport={handleImportClick}
              onClear={() => {
                openModal({
                  title: 'Clear Workspace',
                  message: 'Are you sure you want to clear the entire workspace? This will remove all frames and reset the viewport.',
                  confirmText: 'Clear',
                  cancelText: 'Cancel',
                  onConfirm: () => {
                    workspace.clearWorkspace()
                  },
                  onCancel: () => {
                    // Cancel: do nothing, just close the modal
                  },
                  variant: 'danger',
                })
              }}
              isDrawing={isDrawing}
              onDrawingToggle={() => setIsDrawing(!isDrawing)}
            />
          </div>
        )
      })()}
      {/* Hidden file input for import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />
      <div className={`absolute top-4 right-4 ${workspace.maximizedFrameId ? 'z-[60]' : 'z-10'} ${(workspace.selectedFrame || workspace.maximizedFrameId) ? 'pointer-events-auto' : 'pointer-events-none'}`}>
        <FrameEditorPanel
          selectedFrame={workspace.selectedFrame}
          allFrames={workspace.frames}
          onFrameUpdate={handleFrameUpdate}
          onFrameViewportChange={handleFrameViewportChange}
          onCodeChange={handleCodeChange}
          onCodeRun={handleCodeRun}
          onVectorsUpdate={handleVectorsUpdate}
          onFunctionsUpdate={handleFunctionsUpdate}
          onParametricPlotsUpdate={handleParametricPlotsUpdate}
          onImplicitPlotsUpdate={handleImplicitPlotsUpdate}
          onSurfacePlotsUpdate={handleSurfacePlotsUpdate}
          onImplicitSurfaces3DUpdate={handleImplicitSurfaces3DUpdate}
          onVectorsClear={handleVectorsClear}
          onFunctionsClear={handleFunctionsClear}
          onParametricPlotsClear={handleParametricPlotsClear}
          onImplicitPlotsClear={handleImplicitPlotsClear}
          onSurfacePlotsClear={handleSurfacePlotsClear}
          onImplicitSurfaces3DClear={handleImplicitSurfaces3DClear}
          onDeterminantFillsUpdate={handleDeterminantFillsUpdate}
          onDeterminantFillsClear={handleDeterminantFillsClear}
          onFormulasUpdate={handleFormulasUpdate}
          onFormulasClear={handleFormulasClear}
          externalExecutionResult={autoExecutionResult}
          onFrameDelete={handleFrameDelete}
          onSwitchFrameMode={workspace.switchFrameMode}
          onMaximizeFrame={workspace.maximizeFrame}
          onMinimizeFrame={workspace.minimizeFrame}
          isMaximized={workspace.maximizedFrameId === workspace.selectedFrameId}
        />
      </div>
      {/* Modal */}
      <Modal
        isOpen={modalState.isOpen}
        onClose={closeModal}
        title={modalState.title}
        message={modalState.message}
        confirmText={modalState.confirmText}
        cancelText={modalState.cancelText}
        onConfirm={modalState.onConfirm}
        onCancel={modalState.onCancel}
        variant={modalState.variant}
        secondaryText={modalState.secondaryText}
        onSecondary={modalState.onSecondary}
      />
      {/* Maximized Frame View */}
      {workspace.maximizedFrameId && (() => {
        const maximizedFrame = workspace.frames.find(f => f.id === workspace.maximizedFrameId)
        return maximizedFrame ? (
          <MaximizedFrameView
            frame={maximizedFrame}
            allFrames={workspace.frames}
            onFrameViewportChange={handleFrameViewportChange}
            onMinimize={workspace.minimizeFrame}
            onFrameSelected={workspace.setSelectedFrameId}
            selectedFrameId={workspace.selectedFrameId}
            isDrawing={isDrawing}
            onDrawingModeChange={setIsDrawing}
            onFrameCreated={handleFrameCreated}
          />
        ) : null
      })()}
      </div>
    </ErrorBoundary>
  )
}

export default App

