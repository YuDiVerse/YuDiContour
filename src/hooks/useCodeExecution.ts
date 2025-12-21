import { useState, useCallback } from 'react'
import { flushSync } from 'react-dom'
import { usePyScript } from './usePyScript'
import type { CoordinateFrame, Vector, FunctionPlot, ParametricPlot, ImplicitPlot, SurfacePlot, ImplicitSurface3D, DeterminantFill, FormulaLabel } from '../types'

interface UseCodeExecutionProps {
  selectedFrame: CoordinateFrame | null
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
  onCodeRun?: (frameId: string, code: string) => void
}

export function useCodeExecution({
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
}: UseCodeExecutionProps) {
  const [isRunning, setIsRunning] = useState(false)
  const [localExecutionResult, setLocalExecutionResult] = useState<{ success: boolean; error?: string | any } | null>(null)
  const [showLoading, setShowLoading] = useState(false)
  const { isReady, executeCode, isExecuting } = usePyScript()

  const handleRunWithCode = useCallback(async (codeToExecute: string) => {
    if (!selectedFrame || !isReady) {
      return
    }

    setIsRunning(true)
    setShowLoading(true)
    if (localExecutionResult?.success) {
      setLocalExecutionResult(null)
    }
    
    const loadingStartTime = Date.now()
    const minLoadingTime = 300

    const newVectors: Vector[] = []
    const newFunctions: FunctionPlot[] = []
    const generateId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

    try {
      const estimatedCanvasWidth = typeof window !== 'undefined' ? window.innerWidth : 1920
      const estimatedCanvasHeight = typeof window !== 'undefined' ? window.innerHeight : 1080
      const estimatedZoom = 50
      const pixelsPerUnit = estimatedZoom * (estimatedCanvasWidth / 1000)
      
      const newParametricPlots: ParametricPlot[] = []
      const newImplicitPlots: ImplicitPlot[] = []
      const newSurfacePlots: SurfacePlot[] = []
      const newImplicitSurfaces3D: ImplicitSurface3D[] = []
      const newDeterminantFills: DeterminantFill[] = []
      const newFormulas: FormulaLabel[] = []
      const result = await executeCode(
        codeToExecute,
        selectedFrame.id,
        (vector) => {
          newVectors.push({
            ...vector,
            id: generateId('vec'),
          })
        },
        (func) => {
          newFunctions.push({
            ...func,
            id: generateId('func'),
          })
        },
        (plot) => {
          newParametricPlots.push({
            ...plot,
            id: generateId('param'),
          } as ParametricPlot)
        },
        (plot) => {
          newImplicitPlots.push({
            ...plot,
            id: generateId('implicit'),
          } as ImplicitPlot)
        },
        (plot) => {
          newSurfacePlots.push({
            ...plot,
            id: generateId('surface'),
          } as SurfacePlot)
        },
        (surface) => {
          newImplicitSurfaces3D.push({
            ...surface,
            id: generateId('implicit3d'),
          } as ImplicitSurface3D)
        },
        (fill) => {
          newDeterminantFills.push({
            ...fill,
            id: generateId('det'),
          } as DeterminantFill)
        },
        (formula) => {
          const formulaWithId = {
            ...formula,
            id: generateId('formula'),
          } as FormulaLabel
          newFormulas.push(formulaWithId)
        },
        estimatedCanvasWidth,
        estimatedCanvasHeight,
        pixelsPerUnit
      )
      
      if (result.success) {
        setLocalExecutionResult({ success: true })
        
        flushSync(() => {
          if (onVectorsClear) onVectorsClear(selectedFrame.id)
          if (onFunctionsClear) onFunctionsClear(selectedFrame.id)
          if (onParametricPlotsClear) onParametricPlotsClear(selectedFrame.id)
          if (onImplicitPlotsClear) onImplicitPlotsClear(selectedFrame.id)
          if (onSurfacePlotsClear) onSurfacePlotsClear(selectedFrame.id)
          if (onImplicitSurfaces3DClear) onImplicitSurfaces3DClear(selectedFrame.id)
          if (onDeterminantFillsClear) onDeterminantFillsClear(selectedFrame.id)
          if (onFormulasClear) onFormulasClear(selectedFrame.id)
        })
        
        flushSync(() => {
          if (onVectorsUpdate) onVectorsUpdate(selectedFrame.id, newVectors, true)
          if (onFunctionsUpdate) onFunctionsUpdate(selectedFrame.id, newFunctions, true)
          if (onParametricPlotsUpdate) onParametricPlotsUpdate(selectedFrame.id, newParametricPlots, true)
          if (onImplicitPlotsUpdate) onImplicitPlotsUpdate(selectedFrame.id, newImplicitPlots, true)
          if (onSurfacePlotsUpdate) onSurfacePlotsUpdate(selectedFrame.id, newSurfacePlots, true)
          if (onImplicitSurfaces3DUpdate) onImplicitSurfaces3DUpdate(selectedFrame.id, newImplicitSurfaces3D, true)
          if (onDeterminantFillsUpdate) onDeterminantFillsUpdate(selectedFrame.id, newDeterminantFills, true)
          if (onFormulasUpdate) onFormulasUpdate(selectedFrame.id, newFormulas, true)
        })
        
        if (onCodeRun) {
          onCodeRun(selectedFrame.id, codeToExecute)
        }
      } else {
        let errorMessage = 'Unknown error occurred'
        
        if (result.error) {
          if (typeof result.error === 'string') {
            errorMessage = result.error
          } else if (result.error && typeof result.error === 'object') {
            const err: any = result.error
            if (err.message && typeof err.message === 'string') {
              errorMessage = err.message
            } else if (err.traceback && typeof err.traceback === 'string') {
              errorMessage = err.traceback
            } else {
              try {
                const str = String(err)
                if (str && str !== '[object Object]') {
                  errorMessage = str
                }
              } catch (e) {
                // Ignore
              }
            }
          }
        }
        
        const errorResult = {
          success: false as const,
          error: String(errorMessage),
        }
        flushSync(() => {
          setLocalExecutionResult(errorResult)
        })
        
        flushSync(() => {
          if (onVectorsClear) onVectorsClear(selectedFrame.id)
          if (onFunctionsClear) onFunctionsClear(selectedFrame.id)
        })
      }
    } catch (error: any) {
      let errorMessage = 'Execution failed'
      if (typeof error === 'string') {
        errorMessage = error
      } else if (error && typeof error === 'object') {
        errorMessage = error.message || error.toString() || 'Execution failed'
      }
      const finalErrorMessage = typeof errorMessage === 'string' ? errorMessage : String(errorMessage)
      const errorResult = {
        success: false as const,
        error: finalErrorMessage,
      }
      flushSync(() => {
        setLocalExecutionResult(errorResult)
      })
    } finally {
      setIsRunning(false)
      
      const elapsed = Date.now() - loadingStartTime
      const remaining = Math.max(0, minLoadingTime - elapsed)
      if (remaining > 0) {
        setTimeout(() => {
          setShowLoading(false)
        }, remaining)
      } else {
        setTimeout(() => {
          setShowLoading(false)
        }, 50)
      }
    }
  }, [
    selectedFrame,
    isReady,
    executeCode,
    localExecutionResult,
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
  ])

  return {
    isRunning,
    localExecutionResult,
    showLoading,
    isReady,
    isExecuting,
    handleRunWithCode,
  }
}

