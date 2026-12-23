import { useState, useEffect, useRef, memo, Suspense } from 'react'
import { usePyScript } from '../hooks/usePyScript'
import { useCodeExecution } from '../hooks/useCodeExecution'
import { lazyPart } from './lazyPart'
import { ExecutionResult } from './ExecutionResult'
import { ExecutionControls } from './ExecutionControls'
import type { CoordinateFrame, Vector, FunctionPlot, ParametricPlot, ImplicitPlot, SurfacePlot, ImplicitSurface3D, DeterminantFill, FormulaLabel } from '../types'

const CodeEditor = lazyPart('code editor', () => import('./CodeEditor'))

interface CodePanelProps {
  selectedFrame: CoordinateFrame | null
  onCodeChange: (frameId: string, code: string) => void
  onCodeRun?: (frameId: string, code: string) => void
  onVectorsUpdate?: (frameId: string, vectors: Vector[], replace?: boolean) => void
  onFunctionsUpdate?: (frameId: string, functions: FunctionPlot[], replace?: boolean) => void
  onParametricPlotsUpdate?: (frameId: string, parametricPlots: ParametricPlot[], replace?: boolean) => void
  onImplicitPlotsUpdate?: (frameId: string, implicitPlots: ImplicitPlot[], replace?: boolean) => void
  onSurfacePlotsUpdate?: (frameId: string, surfacePlots: SurfacePlot[], replace?: boolean) => void
  onImplicitSurfaces3DUpdate?: (frameId: string, implicitSurfaces3D: ImplicitSurface3D[], replace?: boolean) => void
  onDeterminantFillsUpdate?: (frameId: string, determinantFills: DeterminantFill[], replace?: boolean) => void
  onFormulasUpdate?: (frameId: string, formulas: FormulaLabel[], replace?: boolean) => void
  onVectorsClear?: (frameId: string) => void
  onFunctionsClear?: (frameId: string) => void
  onParametricPlotsClear?: (frameId: string) => void
  onImplicitPlotsClear?: (frameId: string) => void
  onSurfacePlotsClear?: (frameId: string) => void
  onImplicitSurfaces3DClear?: (frameId: string) => void
  onDeterminantFillsClear?: (frameId: string) => void
  onFormulasClear?: (frameId: string) => void
  externalExecutionResult?: { success: boolean; error?: string } | null // Execution result from external (auto-execution)
  onExecutionErrorChange?: (hasError: boolean) => void // Callback to notify parent of error state changes
}

const DEFAULT_CODE = `import math
import numpy as np
from scipy import linalg

# Predefined functions available:
# - draw(vector, color?) - Draw a vector from origin
# - plot(formula, x_min, x_max, color?, num_points?) - Plot a function
`

function CodePanel({
  selectedFrame,
  onCodeChange,
  onCodeRun,
  onVectorsUpdate,
  onFunctionsUpdate,
  onParametricPlotsUpdate,
  onImplicitPlotsUpdate,
  onSurfacePlotsUpdate,
  onImplicitSurfaces3DUpdate,
  onDeterminantFillsUpdate,
  onFormulasUpdate,
  onVectorsClear,
  onFunctionsClear,
  onParametricPlotsClear,
  onImplicitPlotsClear,
  onSurfacePlotsClear,
  onImplicitSurfaces3DClear,
  onDeterminantFillsClear,
  onFormulasClear,
  externalExecutionResult,
  onExecutionErrorChange,
}: CodePanelProps) {
  const [localCode, setLocalCode] = useState<string>('')
  const { isReady } = usePyScript()
  
  const {
    isRunning,
    localExecutionResult,
    showLoading,
    isExecuting,
    handleRunWithCode,
  } = useCodeExecution({
    selectedFrame,
    onVectorsUpdate,
    onFunctionsUpdate,
    onParametricPlotsUpdate,
    onImplicitPlotsUpdate,
    onSurfacePlotsUpdate,
    onImplicitSurfaces3DUpdate,
    onDeterminantFillsUpdate,
    onFormulasUpdate,
    onVectorsClear,
    onFunctionsClear,
    onParametricPlotsClear,
    onImplicitPlotsClear,
    onSurfacePlotsClear,
    onImplicitSurfaces3DClear,
    onDeterminantFillsClear,
    onFormulasClear,
    onCodeRun,
  })
  
  // Use external result if available, otherwise use local result
  // BUT: if local result is an error, it takes precedence (manual execution errors should always show)
  // This ensures that when user clicks Run and gets an error, it's not hidden by a previous success
  let executionResult: { success: boolean; error?: string } | null = null
  if (localExecutionResult && !localExecutionResult.success) {
    // Manual execution error takes precedence
    executionResult = localExecutionResult
  } else if (externalExecutionResult) {
    // Use external result (from auto-execution)
    executionResult = externalExecutionResult
  } else if (localExecutionResult) {
    // Use local result (manual execution success)
    executionResult = localExecutionResult
  }
  
  // Notify parent of error state changes (for badge indicator)
  // Manual execution results take precedence: if manual execution succeeds, clear the badge
  // even if there's a previous auto-execution error
  useEffect(() => {
    const hasLocalError = !!(localExecutionResult && !localExecutionResult.success)
    const hasLocalSuccess = !!(localExecutionResult && localExecutionResult.success)
    const hasExternalError = !!(externalExecutionResult && !externalExecutionResult.success)
    
    // If manual execution succeeded, always clear the badge (regardless of external errors)
    // Otherwise, show badge if there's any error (local or external)
    const hasAnyError = hasLocalSuccess ? false : (hasLocalError || hasExternalError)
    
    if (onExecutionErrorChange) {
      onExecutionErrorChange(hasAnyError)
    }
  }, [localExecutionResult, externalExecutionResult, onExecutionErrorChange])
  
  // Track previous frame ID to detect actual frame changes (not just object reference changes)
  const previousFrameIdRef = useRef<string | null>(null)
  
  // Update local code when selected frame changes
  useEffect(() => {
    const currentFrameId = selectedFrame?.id || null
    const previousFrameId = previousFrameIdRef.current
    
    // Only clear execution result if the frame ID actually changed
    if (currentFrameId !== previousFrameId) {
      previousFrameIdRef.current = currentFrameId
      
      if (selectedFrame) {
        // Use frame's code if available, otherwise use default
        setLocalCode(selectedFrame.code || DEFAULT_CODE)
      } else {
        setLocalCode('')
      }
    } else if (selectedFrame) {
      // Same frame, just update code if it changed (but don't clear execution result)
      setLocalCode(selectedFrame.code || DEFAULT_CODE)
    }
  }, [selectedFrame])

  // DO NOT update local code when autoExecuteCode changes
  // autoExecuteCode is only for execution, not for updating the displayed code
  // The displayed code should only come from:
  // 1. The frame's code (when frame changes)
  // 2. User edits (when they type)
  // This prevents overwriting user's code when auto-execution happens


  // Sync local code changes back to frame
  const handleCodeChange = (newCode: string) => {
    setLocalCode(newCode)
    if (selectedFrame) {
      onCodeChange(selectedFrame.id, newCode)
    }
  }

  const handleRun = async () => {
    await handleRunWithCode(localCode)
  }

  if (!selectedFrame) {
    return null
  }

  return (
    <div className="h-full p-4 flex flex-col min-h-0 overflow-hidden">
      {!isReady && (
        <div className="mb-4 p-2 bg-warning/20 border border-warning/50 rounded-sm text-sm text-warning">
          Pyodide is loading... (this may take a few seconds)
        </div>
      )}

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <label className="block text-sm font-medium text-text-secondary mb-2 shrink-0">
          Python Code
        </label>
        <Suspense fallback={<div role="status" className="flex-1 border border-border rounded-sm bg-bg-primary p-2 text-sm text-text-secondary">Loading editor...</div>}>
          <CodeEditor
            code={localCode}
            onCodeChange={handleCodeChange}
            placeholder={DEFAULT_CODE}
          />
        </Suspense>
      </div>

      {/* Status messages - below code editor, above Run button */}
      <ExecutionResult
        showLoading={showLoading}
        isRunning={isRunning}
        isExecuting={isExecuting}
        localExecutionResult={localExecutionResult}
        executionResult={executionResult}
      />

      <ExecutionControls
        isReady={isReady}
        isRunning={isRunning}
        isExecuting={isExecuting}
        onRun={handleRun}
      />
    </div>
  )
}

export default memo(CodePanel)

