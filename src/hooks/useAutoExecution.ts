import { useState, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { usePyScript } from './usePyScript'
import type { CoordinateFrame, Vector, FunctionPlot, ParametricPlot, ImplicitPlot, SurfacePlot, ImplicitSurface3D, DeterminantFill, FormulaLabel, ViewportState } from '../types'

interface UseAutoExecutionProps {
  autoExecuteCode: string | null
  autoExecuteFrameId: string | null
  isSliderTriggeredRef: React.MutableRefObject<boolean>
  workspaceViewport: ViewportState
  frames: CoordinateFrame[]
  onVectorsUpdate: (frameId: string, vectors: Vector[], replace?: boolean) => void
  onFunctionsUpdate: (frameId: string, functions: FunctionPlot[], replace?: boolean) => void
  onParametricPlotsUpdate: (frameId: string, parametricPlots: ParametricPlot[], replace?: boolean) => void
  onImplicitPlotsUpdate: (frameId: string, implicitPlots: ImplicitPlot[], replace?: boolean) => void
  onSurfacePlotsUpdate: (frameId: string, surfacePlots: SurfacePlot[], replace?: boolean) => void
  onImplicitSurfaces3DUpdate: (frameId: string, implicitSurfaces3D: ImplicitSurface3D[], replace?: boolean) => void
  onDeterminantFillsUpdate: (frameId: string, determinantFills: DeterminantFill[], replace?: boolean) => void
  onFormulasUpdate: (frameId: string, formulas: FormulaLabel[], replace?: boolean) => void
  onVectorsClear: (frameId: string) => void
  onFunctionsClear: (frameId: string) => void
  onParametricPlotsClear: (frameId: string) => void
  onImplicitPlotsClear: (frameId: string) => void
  onSurfacePlotsClear: (frameId: string) => void
  onImplicitSurfaces3DClear: (frameId: string) => void
  onDeterminantFillsClear: (frameId: string) => void
  onFormulasClear: (frameId: string) => void
  setAutoExecuteCode: (code: string | null) => void
  setAutoExecuteFrameId: (frameId: string | null) => void
}

export function useAutoExecution({
  autoExecuteCode,
  autoExecuteFrameId,
  isSliderTriggeredRef,
  workspaceViewport,
  frames,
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
  setAutoExecuteCode,
  setAutoExecuteFrameId,
}: UseAutoExecutionProps) {
  const { isReady, executeCode, isExecuting } = usePyScript()
  const [autoExecutionResult, setAutoExecutionResult] = useState<{ success: boolean; error?: string } | null>(null)
  
  const viewportCacheKeyRef = useRef<string>('')
  const lastExecutionTimeRef = useRef<number>(0)
  const THROTTLE_MS = 50

  useEffect(() => {
    const mainViewportKey = `${workspaceViewport.zoom.toFixed(4)}_${workspaceViewport.x.toFixed(1)}_${workspaceViewport.y.toFixed(1)}`
    
    let frameViewportKey = ''
    if (autoExecuteFrameId) {
      const frame = frames.find(f => f.id === autoExecuteFrameId)
      if (frame) {
        frameViewportKey = `_frame_${frame.viewport.zoom.toFixed(4)}_${frame.viewport.x.toFixed(1)}_${frame.viewport.y.toFixed(1)}`
      }
    }
    
    const viewportKey = mainViewportKey + frameViewportKey
    const now = Date.now()
    
    const oldKey = viewportCacheKeyRef.current
    
    const oldMainZoom = oldKey !== '' ? oldKey.split('_')[0] : ''
    const newMainZoom = viewportKey.split('_')[0]
    const mainZoomChanged = oldMainZoom !== '' && oldMainZoom !== newMainZoom
    
    let frameZoomChanged = false
    if (frameViewportKey) {
      const oldFrameZoom = oldKey.includes('_frame_') ? oldKey.split('_frame_')[1]?.split('_')[0] : ''
      const newFrameZoom = frameViewportKey.split('_frame_')[1]?.split('_')[0]
      frameZoomChanged = oldFrameZoom !== '' && oldFrameZoom !== newFrameZoom
    }
    
    const zoomChanged = mainZoomChanged || frameZoomChanged
    
    const isSliderTriggered = isSliderTriggeredRef.current
    if (oldKey === '') {
      // First execution - always run
    } else if (isSliderTriggered) {
      // Slider-triggered - always execute immediately
      isSliderTriggeredRef.current = false
    } else if (!zoomChanged && viewportKey === viewportCacheKeyRef.current && (now - lastExecutionTimeRef.current) < THROTTLE_MS) {
      return
    }
    
    if (autoExecuteCode && autoExecuteFrameId && isReady) {
      if (isExecuting) {
        return
      }
      
      const codeToExecute = autoExecuteCode
      const frameIdToExecute = autoExecuteFrameId
      
      const newVectors: Vector[] = []
      const newFunctions: FunctionPlot[] = []
      const generateId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

      const estimatedCanvasWidth = typeof window !== 'undefined' ? window.innerWidth : 1920
      const estimatedCanvasHeight = typeof window !== 'undefined' ? window.innerHeight : 1080
      
      let pixelsPerUnit = workspaceViewport.zoom * (estimatedCanvasWidth / 1000)
      
      if (frameIdToExecute) {
        const frame = frames.find(f => f.id === frameIdToExecute)
        if (frame) {
          pixelsPerUnit = pixelsPerUnit * frame.viewport.zoom
        }
      }
      
      const isSliderTriggeredForExecution = isSliderTriggeredRef.current
      isSliderTriggeredRef.current = false
      
      const newParametricPlots: ParametricPlot[] = []
      const newImplicitPlots: ImplicitPlot[] = []
      const newSurfacePlots: SurfacePlot[] = []
      const newImplicitSurfaces3D: ImplicitSurface3D[] = []
      const newDeterminantFills: DeterminantFill[] = []
      const newFormulas: FormulaLabel[] = []
      
      executeCode(
        codeToExecute,
        frameIdToExecute,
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
          newParametricPlots.push(plot as ParametricPlot)
        },
        (plot) => {
          newImplicitPlots.push(plot as ImplicitPlot)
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
        pixelsPerUnit,
        isSliderTriggeredForExecution
      ).then((result) => {
        viewportCacheKeyRef.current = viewportKey
        lastExecutionTimeRef.current = Date.now()
        
        if (result.success) {
          setAutoExecutionResult({ success: true })
          flushSync(() => {
            onVectorsClear(frameIdToExecute)
            onFunctionsClear(frameIdToExecute)
            onParametricPlotsClear(frameIdToExecute)
            onImplicitPlotsClear(frameIdToExecute)
            onFormulasClear(frameIdToExecute)
          })
          flushSync(() => {
            onVectorsUpdate(frameIdToExecute, newVectors, true)
            onFunctionsUpdate(frameIdToExecute, newFunctions, true)
            onParametricPlotsUpdate(frameIdToExecute, newParametricPlots, true)
            onImplicitPlotsUpdate(frameIdToExecute, newImplicitPlots, true)
            onSurfacePlotsUpdate(frameIdToExecute, newSurfacePlots, true)
            onImplicitSurfaces3DUpdate(frameIdToExecute, newImplicitSurfaces3D, true)
            onDeterminantFillsUpdate(frameIdToExecute, newDeterminantFills, true)
            onFormulasUpdate(frameIdToExecute, newFormulas, true)
          })
        } else {
          const errorMessage = result.error?.message || 
                              (typeof result.error === 'string' ? result.error : result.error?.toString()) || 
                              'Unknown error occurred'
          const errorResult = {
            success: false as const,
            error: errorMessage,
          }
          setAutoExecutionResult(errorResult)
          
          flushSync(() => {
            onVectorsClear(frameIdToExecute)
            onFunctionsClear(frameIdToExecute)
            onParametricPlotsClear(frameIdToExecute)
            onImplicitPlotsClear(frameIdToExecute)
            onSurfacePlotsClear(frameIdToExecute)
            onImplicitSurfaces3DClear(frameIdToExecute)
            onDeterminantFillsClear(frameIdToExecute)
            onFormulasClear(frameIdToExecute)
          })
        }
        setAutoExecuteCode(null)
        setAutoExecuteFrameId(null)
      }).catch((error) => {
        const errorMessage = error?.message || error?.toString() || 'Execution failed'
        setAutoExecutionResult({
          success: false,
          error: errorMessage,
        })
        flushSync(() => {
          onVectorsClear(frameIdToExecute)
          onFunctionsClear(frameIdToExecute)
          onParametricPlotsClear(frameIdToExecute)
          onImplicitPlotsClear(frameIdToExecute)
          onSurfacePlotsClear(frameIdToExecute)
          onImplicitSurfaces3DClear(frameIdToExecute)
          onDeterminantFillsClear(frameIdToExecute)
        })
        setAutoExecuteCode(null)
        setAutoExecuteFrameId(null)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoExecuteCode, autoExecuteFrameId, isReady, isExecuting, workspaceViewport, frames])

  return {
    autoExecutionResult,
  }
}

