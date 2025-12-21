import { useCallback, useRef } from 'react'
import { flushSync } from 'react-dom'
import { generateCode } from '../utils/codeGenerator'
import { clearQueuedExecutionsForFrame } from './usePyScript'
import { debounce } from '../utils/debounce'
import type { CoordinateFrame, Vector, FunctionPlot, ParametricPlot, ImplicitPlot, SurfacePlot, ImplicitSurface3D, DeterminantFill, FormulaLabel } from '../types'

interface UseFrameUpdatesProps {
  frames: CoordinateFrame[]
  updateFrame: (frameId: string, updates: Partial<CoordinateFrame>) => void
  setAutoExecuteCode: (code: string | null) => void
  setAutoExecuteFrameId: (frameId: string | null) => void
  isSliderTriggeredRef: React.MutableRefObject<boolean>
}

export function useFrameUpdates({
  frames,
  updateFrame,
  setAutoExecuteCode,
  setAutoExecuteFrameId,
  isSliderTriggeredRef,
}: UseFrameUpdatesProps) {
  const debouncedCodeGenerationRef = useRef<Map<string, ReturnType<typeof debounce>>>(new Map())

  const handleFrameUpdate = useCallback((frameId: string, updates: Partial<CoordinateFrame>) => {
    const currentFrame = frames.find(f => f.id === frameId)
    if (!currentFrame) return
    
    const updatedFrame = {
      ...currentFrame,
      ...updates,
    }
    
    // If origin, base vectors, or parameters changed, regenerate code while preserving user code
    if (updates.origin || updates.baseI || updates.baseJ || updates.parameters) {
      const isSliderChange = updates.parameters !== undefined || updates.baseI !== undefined || updates.baseJ !== undefined
      
      if (isSliderChange) {
        const regeneratedCode = generateCode(updatedFrame, currentFrame.code)
        
        updateFrame(frameId, updatedFrame)
        clearQueuedExecutionsForFrame(frameId)
        
        if (!debouncedCodeGenerationRef.current.has(frameId + '_slider')) {
          const debouncedFn = debounce((frameId: string, code: string) => {
            clearQueuedExecutionsForFrame(frameId)
            updateFrame(frameId, { code })
            requestAnimationFrame(() => {
              isSliderTriggeredRef.current = true
              flushSync(() => {
                setAutoExecuteCode(code)
                setAutoExecuteFrameId(frameId)
              })
            })
          }, 10)
          debouncedCodeGenerationRef.current.set(frameId + '_slider', debouncedFn)
        }
        
        const debouncedFn = debouncedCodeGenerationRef.current.get(frameId + '_slider')!
        debouncedFn(frameId, regeneratedCode)
      } else {
        if (!debouncedCodeGenerationRef.current.has(frameId)) {
          const debouncedFn = debounce((frameId: string, frame: CoordinateFrame, existingCode: string) => {
            const regeneratedCode = generateCode(frame, existingCode)
            const finalFrame = { ...frame, code: regeneratedCode }
            updateFrame(frameId, finalFrame)
            flushSync(() => {
              setAutoExecuteCode(regeneratedCode)
              setAutoExecuteFrameId(frameId)
            })
          }, 300)
          debouncedCodeGenerationRef.current.set(frameId, debouncedFn)
        }
        
        const debouncedFn = debouncedCodeGenerationRef.current.get(frameId)!
        debouncedFn(frameId, updatedFrame, currentFrame.code)
        updateFrame(frameId, updatedFrame)
      }
    } else {
      updateFrame(frameId, updatedFrame)
    }
  }, [frames, updateFrame, setAutoExecuteCode, setAutoExecuteFrameId, isSliderTriggeredRef])

  const handleCodeChange = useCallback((frameId: string, code: string) => {
    handleFrameUpdate(frameId, { code })
  }, [handleFrameUpdate])

  const createUpdateHandler = <T,>(
    property: keyof CoordinateFrame,
    getValue: (frame: CoordinateFrame) => T[] | undefined
  ) => {
    return useCallback((frameId: string, items: T[], replace: boolean = false) => {
      const frame = frames.find(f => f.id === frameId)
      if (frame) {
        updateFrame(frameId, {
          [property]: replace ? items : [...(getValue(frame) || []), ...items],
        } as Partial<CoordinateFrame>)
      }
    }, [frames, updateFrame])
  }

  const createClearHandler = (property: keyof CoordinateFrame) => {
    return useCallback((frameId: string) => {
      updateFrame(frameId, { [property]: [] } as Partial<CoordinateFrame>)
    }, [updateFrame])
  }

  const handleVectorsUpdate = createUpdateHandler<Vector>('vectors', (f) => f.vectors)
  const handleFunctionsUpdate = createUpdateHandler<FunctionPlot>('functions', (f) => f.functions)
  const handleParametricPlotsUpdate = createUpdateHandler<ParametricPlot>('parametricPlots', (f) => f.parametricPlots)
  const handleImplicitPlotsUpdate = createUpdateHandler<ImplicitPlot>('implicitPlots', (f) => f.implicitPlots)
  const handleSurfacePlotsUpdate = createUpdateHandler<SurfacePlot>('surfacePlots', (f) => f.surfacePlots)
  const handleImplicitSurfaces3DUpdate = createUpdateHandler<ImplicitSurface3D>('implicitSurfaces3D', (f) => f.implicitSurfaces3D)
  const handleDeterminantFillsUpdate = createUpdateHandler<DeterminantFill>('determinantFills', (f) => f.determinantFills)
  const handleFormulasUpdate = createUpdateHandler<FormulaLabel>('formulas', (f) => f.formulas)

  const handleVectorsClear = createClearHandler('vectors')
  const handleFunctionsClear = createClearHandler('functions')
  const handleParametricPlotsClear = createClearHandler('parametricPlots')
  const handleImplicitPlotsClear = createClearHandler('implicitPlots')
  const handleSurfacePlotsClear = createClearHandler('surfacePlots')
  const handleImplicitSurfaces3DClear = createClearHandler('implicitSurfaces3D')
  const handleDeterminantFillsClear = createClearHandler('determinantFills')
  const handleFormulasClear = createClearHandler('formulas')

  return {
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
  }
}

